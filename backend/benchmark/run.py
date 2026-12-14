"""Benchmark for the RAG pipeline: retrieval quality, prompt size, latency and cache.

Run it inside the running `web` container, so it uses the same database,
vector store, models and settings as the app:

    docker compose exec web python -m benchmark.run                  # retrieval only, no LLM key needed
    docker compose exec web python -m benchmark.run --mode all       # + end-to-end answers (uses your LLM key)

It registers a throwaway user, uploads the documents in benchmark/corpus,
waits for the worker to index them, and asks the 50 questions in
benchmark/questions.json (40 English, 5 Hindi, 5 Punjabi), whose answers are
known. Results go to benchmark/results/<timestamp>.md and .json.

Part 1, retrieval (in-process): for every question, where does the first chunk
that contains the expected fact rank when using dense vectors only, hybrid
search (dense + BM25 fused with RRF), and hybrid search + cross-encoder
reranking? Also: how many prompt tokens the context takes with 7, 5 or 3
chunks, and how long retrieval and reranking take.

Part 2, end-to-end (over the HTTP API, calls the LLM):
  pass 1  every question once, with an empty cache: latency, tokens, whether the
          answer contains the expected fact and is in the question's language
  pass 2  the same questions again: cache hit rate and cached latency
  pass 3  15 paraphrases: 9 mean the same thing (a hit is good) and 6 only look
          similar but have a different answer (a hit is a wrong answer)
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import statistics
import sys
import time
import uuid
from typing import Any, Callable, Dict, List, Optional

HERE = pathlib.Path(__file__).resolve().parent
K_CANDIDATES = 7  # what both chat endpoints retrieve before reranking

DIGITS = str.maketrans("०१२३४५६७८९੦੧੨੩੪੫੬੭੮੯", "01234567890123456789")


def log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


# --------------------------------------------------------------------------
# HTTP helper (works with requests.Session, or a FastAPI TestClient in tests)
# --------------------------------------------------------------------------
class Api:
    def __init__(self, client: Any, prefix: str):
        self.client = client
        self.prefix = prefix.rstrip("/")
        self.token: Optional[str] = None

    def call(self, method: str, path: str, timeout: float = 300, **kwargs: Any) -> Any:
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        fn = getattr(self.client, method)
        try:
            r = fn(self.prefix + path, headers=headers, timeout=timeout, **kwargs)
        except TypeError:  # TestClient has no timeout argument
            r = fn(self.prefix + path, headers=headers, **kwargs)
        if r.status_code >= 400:
            try:
                detail = r.json().get("message") or r.json().get("detail") or r.text
            except Exception:
                detail = r.text
            raise RuntimeError(f"{method.upper()} {path} -> {r.status_code}: {str(detail)[:600]}")
        return r.json() if r.content else None


# --------------------------------------------------------------------------
# Setup: throwaway user + corpus upload
# --------------------------------------------------------------------------
def setup(api: Api, corpus_dir: pathlib.Path, index_timeout: float) -> Dict[str, Any]:
    email = f"benchmark-{int(time.time())}@example.com"
    password = uuid.uuid4().hex
    api.call("post", "/auth/register", json={"email": email, "password": password, "full_name": "Benchmark"})
    login = api.call("post", "/auth/login", json={"email": email, "password": password})
    api.token = login["access_token"]
    user_id = login["user"]["id"]
    log(f"Created benchmark user {email}")

    files = sorted(corpus_dir.glob("*.txt"))
    if not files:
        raise SystemExit(f"No .txt files in {corpus_dir}")
    for f in files:
        api.call("post", "/documents/upload", files={"file": (f.name, f.read_bytes(), "text/plain")})
    log(f"Uploaded {len(files)} documents; waiting for the worker to index them "
        "(the first run also downloads the embedding model, which can take several minutes)")

    deadline = time.time() + index_timeout
    while True:
        docs = api.call("get", "/documents/")
        pending = [d["name"] for d in docs if d["status"] == "processing"]
        failed = [f'{d["name"]}: {d.get("error_message")}' for d in docs if d["status"] == "failed"]
        if failed:
            raise SystemExit("Indexing failed:\n  " + "\n  ".join(failed))
        if not pending:
            break
        if time.time() > deadline:
            raise SystemExit(f"Timed out waiting for indexing: {pending}. Is the worker running? "
                             "Try a longer --index-timeout.")
        time.sleep(3)
    log("All documents indexed")
    return {"user_id": user_id, "email": email, "documents": docs}


def cleanup(api: Api, info: Dict[str, Any], session_ids: List[str]) -> None:
    for sid in session_ids:
        try:
            api.call("delete", f"/chat/sessions/{sid}")
        except Exception as e:  # cleanup must not hide the results
            log(f"Could not delete session {sid}: {e}")
    for d in info.get("documents", []):
        try:
            api.call("delete", f"/documents/{d['id']}")
        except Exception as e:
            log(f"Could not delete document {d['name']}: {e}")


# --------------------------------------------------------------------------
# Scoring helpers
# --------------------------------------------------------------------------
def first_relevant_rank(chunks: List[Dict[str, Any]], expected: List[str]) -> Optional[int]:
    for i, c in enumerate(chunks, 1):
        text = (c.get("document") or "").lower()
        if any(p.lower() in text for p in expected):
            return i
    return None


def answer_has_fact(answer: str, expected: List[str]) -> bool:
    norm = answer.translate(DIGITS).lower()
    return any(p.translate(DIGITS).lower() in norm for p in expected)


def answer_in_language(answer: str, lang: str) -> bool:
    deva = sum(1 for ch in answer if "ऀ" <= ch <= "ॿ")
    guru = sum(1 for ch in answer if "਀" <= ch <= "੿")
    if lang == "hi":
        return deva > guru and deva >= 5
    if lang == "pa":
        return guru > deva and guru >= 5
    return deva + guru < 5


def pct(values: List[float], p: float) -> Optional[float]:
    if not values:
        return None
    s = sorted(values)
    idx = min(len(s) - 1, max(0, round(p / 100 * (len(s) - 1))))
    return s[idx]


def summary(values: List[float]) -> Dict[str, Optional[float]]:
    return {
        "n": len(values),
        "mean": round(statistics.mean(values), 1) if values else None,
        "p50": round(pct(values, 50), 1) if values else None,
        "p95": round(pct(values, 95), 1) if values else None,
    }


def rate(hits: int, total: int) -> Optional[float]:
    return round(100.0 * hits / total, 1) if total else None


# --------------------------------------------------------------------------
# Part 1: retrieval (in-process)
# --------------------------------------------------------------------------
def run_retrieval(user_id: str, questions: List[Dict[str, Any]]) -> Dict[str, Any]:
    from app.core.database import SessionLocal
    from app.reranker.reranker import reranker
    from app.retriever.hybrid import hybrid_retriever
    from app.services.embedding import embedding_service
    from app.services.llm import llm_service
    from app.vector_store.chroma import vector_store

    count_tokens: Callable[[str], int] = llm_service._estimate_tokens
    uid = uuid.UUID(user_id)
    db = SessionLocal()
    try:
        log("Retrieval: warming up models (not timed)")
        hybrid_retriever.retrieve(db=db, user_id=uid, query="warm up", k=K_CANDIDATES)
        reranker_loaded = reranker.model is not None
        if not reranker_loaded:
            log("WARNING: the reranker model did not load; 'reranked' will equal 'hybrid'")

        rows = []
        for q in questions:
            # The pipeline translates Hindi/Punjabi to English before searching
            query = q.get("english") or q["question"]
            expected = q["expect_in_context"]

            t0 = time.perf_counter()
            dense = vector_store.similarity_search(
                query_embedding=embedding_service.embed_query(query),
                k=K_CANDIDATES,
                filter_dict={"user_id": str(uid)},
            )
            t1 = time.perf_counter()
            hybrid = hybrid_retriever.retrieve(db=db, user_id=uid, query=query, k=K_CANDIDATES)
            t2 = time.perf_counter()
            reranked = reranker.rerank(query=query, chunks=[dict(c) for c in hybrid], top_n=K_CANDIDATES)
            t3 = time.perf_counter()

            def ctx_tokens(chunks: List[Dict[str, Any]]) -> int:
                return count_tokens("\n\n".join(
                    f"[Source page: {c['metadata'].get('page')}]: {c['document']}" for c in chunks))

            rows.append({
                "id": q["id"], "lang": q["lang"], "query": query,
                "rank_dense": first_relevant_rank(dense, expected),
                "rank_hybrid": first_relevant_rank(hybrid, expected),
                "rank_reranked": first_relevant_rank(reranked, expected),
                "tokens_7": ctx_tokens(hybrid[:7]),
                "tokens_5": ctx_tokens(reranked[:5]),
                "tokens_3": ctx_tokens(reranked[:3]),
                "ms_dense": (t1 - t0) * 1000,
                "ms_hybrid": (t2 - t1) * 1000,
                "ms_rerank": (t3 - t2) * 1000,
            })
    finally:
        db.close()

    n = len(rows)

    def method(key: str) -> Dict[str, Any]:
        ranks = [r[key] for r in rows]
        return {
            "hit@1": rate(sum(1 for x in ranks if x and x <= 1), n),
            "hit@3": rate(sum(1 for x in ranks if x and x <= 3), n),
            "hit@5": rate(sum(1 for x in ranks if x and x <= 5), n),
            "hit@7": rate(sum(1 for x in ranks if x and x <= 7), n),
            "mrr@7": round(sum(1.0 / x for x in ranks if x) / n, 3) if n else None,
        }

    log("Retrieval: replaying semantic cache lookups at several thresholds")
    sweep = cache_threshold_sweep(questions)

    return {
        "reranker_loaded": reranker_loaded,
        "cache_sweep": sweep,
        "questions": n,
        "methods": {
            "dense only": method("rank_dense"),
            "hybrid (dense + BM25, RRF)": method("rank_hybrid"),
            "hybrid + reranker": method("rank_reranked"),
        },
        "context_tokens": {
            "7 chunks (no reranking)": summary([r["tokens_7"] for r in rows]),
            "top 5 after reranking (/message)": summary([r["tokens_5"] for r in rows]),
            "top 3 after reranking (/message/stream)": summary([r["tokens_3"] for r in rows]),
        },
        "latency_ms": {
            "dense search": summary([r["ms_dense"] for r in rows]),
            "hybrid search": summary([r["ms_hybrid"] for r in rows]),
            f"reranking {K_CANDIDATES} chunks": summary([r["ms_rerank"] for r in rows]),
        },
        "rows": rows,
    }


CACHE_THRESHOLDS = [0.80, 0.85, 0.88, 0.90, 0.92, 0.93, 0.94, 0.95, 0.96, 0.97, 0.98]


def cache_threshold_sweep(questions: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Replays the semantic cache lookups of the end-to-end passes offline.

    Uses the cache's own embedding and script scoping, without the LLM. The cache
    holds the 50 questions in order (pass 1); each paraphrase is then looked up
    against them (pass 3). For every threshold this counts:
      - collisions: a question in pass 1 that would be answered from the cache
        entry of an earlier, different question (always wrong)
      - same-meaning paraphrases served the original's answer (correct hits)
      - different-meaning paraphrases served a cached answer (wrong hits)
    """
    from app.services.cache import query_script
    from app.services.embedding import embedding_service

    texts = [q["question"] for q in questions]
    vecs = embedding_service.embed_documents(texts)
    scripts = [query_script(t) for t in texts]

    def nearest(vec: List[float], script: str, upto: int) -> tuple:
        best, best_i = -1.0, None
        for j in range(upto):
            if scripts[j] != script:
                continue
            sim = sum(a * b for a, b in zip(vec, vecs[j]))
            if sim > best:
                best, best_i = sim, j
        return best, best_i

    collisions = []
    for i, q in enumerate(questions):
        sim, j = nearest(vecs[i], scripts[i], i)
        if j is not None:
            collisions.append({"id": q["id"], "nearest": questions[j]["id"], "similarity": round(sim, 4)})

    paras = []
    for i, q in enumerate(questions):
        if "paraphrase" not in q:
            continue
        text = q["paraphrase"]["question"]
        sim, j = nearest(embedding_service.embed_query(text), query_script(text), len(questions))
        paras.append({"id": q["id"] + "-para", "same_answer": q["paraphrase"]["same_answer"],
                      "nearest": questions[j]["id"] if j is not None else None,
                      "correct_if_hit": q["paraphrase"]["same_answer"] and j == i,
                      "similarity": round(sim, 4)})

    same = [p for p in paras if p["same_answer"]]
    rows = []
    for t in CACHE_THRESHOLDS:
        hits = [p for p in paras if p["similarity"] >= t]
        rows.append({
            "threshold": t,
            "collisions": sum(1 for c in collisions if c["similarity"] >= t),
            "paraphrase_correct_hits": sum(1 for p in hits if p["correct_if_hit"]),
            "paraphrase_wrong_hits": sum(1 for p in hits if not p["correct_if_hit"]),
        })
    safe = [r["threshold"] for r in rows if r["collisions"] == 0 and r["paraphrase_wrong_hits"] == 0]
    return {
        "same_meaning": len(same),
        "different_meaning": len(paras) - len(same),
        "rows": rows,
        "lowest_safe_threshold": min(safe) if safe else None,
        "highest_wrong_similarity": max([c["similarity"] for c in collisions]
                                        + [p["similarity"] for p in paras if not p["correct_if_hit"]], default=None),
        "same_meaning_similarity": {
            "min": min((p["similarity"] for p in same), default=None),
            "p50": pct([p["similarity"] for p in same], 50),
            "max": max((p["similarity"] for p in same), default=None),
        },
        "collisions": sorted(collisions, key=lambda c: -c["similarity"])[:10],
        "paraphrases": paras,
    }


# --------------------------------------------------------------------------
# Part 2: end-to-end over the API
# --------------------------------------------------------------------------
RATE_LIMIT_MARKERS = ("429", "quota", "resourceexhausted", "rate limit", "too many requests")


def is_rate_limit(error: str) -> bool:
    return any(m in error.lower() for m in RATE_LIMIT_MARKERS)


def ask(api: Api, session_id: str, text: str, provider: Optional[str], retries: int, delay: float) -> Dict[str, Any]:
    body: Dict[str, Any] = {"content": text}
    if provider:
        body["llm_provider"] = provider
    last_err = ""
    for attempt in range(retries + 1):
        if delay:
            time.sleep(delay)
        t0 = time.perf_counter()
        try:
            msg = api.call("post", f"/chat/sessions/{session_id}/message", json=body)
        except Exception as e:  # rate limits and provider hiccups
            last_err = str(e).split(": ", 1)[-1]
            # Provider rate limits usually reset within a minute
            wait = 60 if is_rate_limit(last_err) else 5 * 3 ** attempt
            if attempt < retries:
                log(f"  request failed: {last_err}\n  retrying in {wait}s")
                time.sleep(wait)
            continue
        ms = (time.perf_counter() - t0) * 1000
        model = msg.get("llm_model") or ""
        return {
            "latency_ms": ms,
            "cached": model.endswith("(cached)"),
            "tokens": msg.get("tokens_used") or 0,
            "model": model,
            "answer": msg.get("content") or "",
        }
    return {"error": last_err}


def run_e2e(api: Api, questions: List[Dict[str, Any]], provider: Optional[str], retries: int,
            delay: float, session_ids: List[str]) -> Dict[str, Any]:
    def new_session(title: str) -> str:
        sid = api.call("post", "/chat/sessions", json={"title": title})["id"]
        session_ids.append(sid)
        return sid

    stopped: Dict[str, Any] = {"reason": None}

    def run_pass(name: str, items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        if stopped["reason"]:
            return out
        sid = new_session(f"benchmark: {name}")
        for i, it in enumerate(items, 1):
            res = ask(api, sid, it["text"], provider, retries, delay)
            res.update({k: v for k, v in it.items() if k != "text"}, question=it["text"])
            out.append(res)
            status = "error" if "error" in res else ("cache hit" if res["cached"] else f"{res['latency_ms']:.0f} ms")
            log(f"  {name} {i}/{len(items)} {it['id']}: {status}")
            if i == 3 and all("error" in r for r in out):
                raise SystemExit(
                    "The first 3 questions all failed, so the LLM call itself is failing. Last error:\n  "
                    + out[-1]["error"]
                    + "\nIf the model was not found, list the models your key can use with\n"
                    "  docker compose exec web python -m benchmark.list_models\n"
                    "then set GEMINI_MODEL (or OPENAI_MODEL) in .env and run: docker compose up -d")
            recent = out[-5:]
            if len(recent) == 5 and all("error" in r for r in recent):
                stopped["reason"] = (f"stopped during the {name} pass after 5 failed questions in a row "
                                     f"(last error: {recent[-1]['error'][:300]})")
                log(f"\nStopping: {stopped['reason']}\nThe report covers the questions answered so far.")
                break
        return out

    log("End-to-end pass 1: every question once (empty cache)")
    p1 = run_pass("cold", [{"id": q["id"], "lang": q["lang"], "text": q["question"],
                            "expect": q["expect_in_answer"]} for q in questions])
    log("End-to-end pass 2: the same questions again")
    p2 = run_pass("repeat", [{"id": q["id"], "lang": q["lang"], "text": q["question"],
                              "expect": q["expect_in_answer"]} for q in questions])
    log("End-to-end pass 3: paraphrases")
    para_items = [{"id": q["id"] + "-para", "lang": q["lang"], "text": q["paraphrase"]["question"],
                   "same_answer": q["paraphrase"]["same_answer"],
                   "expect": q["expect_in_answer"] if q["paraphrase"]["same_answer"] else None}
                  for q in questions if "paraphrase" in q]
    p3 = run_pass("paraphrase", para_items)

    def ok(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        return [r for r in rows if "error" not in r]

    for rows in (p1, p2, p3):
        for r in ok(rows):
            if r.get("expect"):
                r["has_fact"] = answer_has_fact(r["answer"], r["expect"])
            r["right_language"] = answer_in_language(r["answer"], r["lang"])

    p1_ok, p2_ok, p3_ok = ok(p1), ok(p2), ok(p3)
    p1_fresh = [r for r in p1_ok if not r["cached"]]
    hits_p2 = [r for r in p2_ok if r["cached"]]
    same = [r for r in p3_ok if r["same_answer"]]
    diff = [r for r in p3_ok if not r["same_answer"]]
    langs = sorted({r["lang"] for r in p1_ok})

    p50_fresh = pct([r["latency_ms"] for r in p1_fresh], 50)
    p50_hit = pct([r["latency_ms"] for r in hits_p2], 50)

    return {
        "provider": provider or "default",
        "stopped_early": stopped["reason"],
        "errors": {"cold": len(p1) - len(p1_ok), "repeat": len(p2) - len(p2_ok), "paraphrase": len(p3) - len(p3_ok)},
        "cold": {
            "answered": len(p1_ok),
            "unexpected_cache_hits": [r["id"] for r in p1_ok if r["cached"]],
            "latency_ms_without_cache": summary([r["latency_ms"] for r in p1_fresh]),
            "tokens_final_llm_call": summary([float(r["tokens"]) for r in p1_fresh]),
            "answers_with_expected_fact_pct": rate(sum(1 for r in p1_ok if r.get("has_fact")), len(p1_ok)),
            "answers_in_question_language_pct": {
                lang: rate(sum(1 for r in p1_ok if r["lang"] == lang and r["right_language"]),
                           sum(1 for r in p1_ok if r["lang"] == lang)) for lang in langs},
        },
        "repeat": {
            "cache_hit_rate_pct": rate(len(hits_p2), len(p2_ok)),
            "latency_ms_cache_hits": summary([r["latency_ms"] for r in hits_p2]),
            "answers_with_expected_fact_pct": rate(sum(1 for r in p2_ok if r.get("has_fact")), len(p2_ok)),
        },
        "speedup_p50": round(p50_fresh / p50_hit, 1) if p50_fresh and p50_hit else None,
        "paraphrase": {
            "same_meaning": len(same),
            "same_meaning_hits": sum(1 for r in same if r["cached"]),
            "same_meaning_hit_rate_pct": rate(sum(1 for r in same if r["cached"]), len(same)),
            "different_meaning": len(diff),
            "wrong_cache_hits": [r["id"] for r in diff if r["cached"]],
        },
        "passes": {"cold": p1, "repeat": p2, "paraphrase": p3},
    }


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------
def fmt(v: Any, unit: str = "") -> str:
    return "n/a" if v is None else f"{v:,}{unit}" if isinstance(v, int) else f"{v}{unit}"


def render(report: Dict[str, Any]) -> str:
    env = report["environment"]
    out = [f"# RAG benchmark, {report['started_at']}", ""]
    out += [f"- Corpus: {env['documents']} documents, {env['chunks']} chunks; {env['questions']} questions "
            f"({env['languages']})",
            f"- Embedding model: `{env['embedding_model']}`; reranker: `{env['rerank_model']}`; "
            f"device: {env['device']}",
            f"- Candidates retrieved: {K_CANDIDATES}; semantic cache threshold: {env['cache_threshold']}", ""]

    r = report.get("retrieval")
    if r:
        out += ["## Retrieval", "",
                "Share of questions where a chunk containing the expected fact is in the top k.", "",
                "| Method | hit@1 | hit@3 | hit@5 | hit@7 | MRR@7 |", "| --- | --- | --- | --- | --- | --- |"]
        for name, m in r["methods"].items():
            out.append(f"| {name} | {fmt(m['hit@1'], '%')} | {fmt(m['hit@3'], '%')} | {fmt(m['hit@5'], '%')} "
                       f"| {fmt(m['hit@7'], '%')} | {fmt(m['mrr@7'])} |")
        if not r["reranker_loaded"]:
            out.append("\n**The reranker model did not load, so the reranked row is not meaningful.**")
        out += ["", "Prompt context size (tokens):", "", "| Context | mean | p50 | p95 |", "| --- | --- | --- | --- |"]
        for name, s in r["context_tokens"].items():
            out.append(f"| {name} | {fmt(s['mean'])} | {fmt(s['p50'])} | {fmt(s['p95'])} |")
        t7 = r["context_tokens"]["7 chunks (no reranking)"]["mean"]
        for name in ("top 5 after reranking (/message)", "top 3 after reranking (/message/stream)"):
            tk = r["context_tokens"][name]["mean"]
            if t7 and tk is not None:
                out.append(f"\n{name}: {round(100 * (1 - tk / t7), 1)}% fewer context tokens than all {K_CANDIDATES} chunks.")
        out += ["", "| Step | mean ms | p50 ms | p95 ms |", "| --- | --- | --- | --- |"]
        for name, s in r["latency_ms"].items():
            out.append(f"| {name} | {fmt(s['mean'])} | {fmt(s['p50'])} | {fmt(s['p95'])} |")
        out.append("")

        cs = r.get("cache_sweep")
        if cs:
            out += ["## Semantic cache threshold", "",
                    "Cache lookups replayed offline with the cache's embedding, for each threshold. A collision is a "
                    "question answered from an earlier, different question's cache entry.", "",
                    f"| Threshold | collisions (of {r['questions']}) | same-meaning paraphrases hit (of "
                    f"{cs['same_meaning']}) | wrong paraphrase hits (of {cs['different_meaning']}) |",
                    "| --- | --- | --- | --- |"]
            for row in cs["rows"]:
                out.append(f"| {row['threshold']} | {row['collisions']} | {row['paraphrase_correct_hits']} "
                           f"| {row['paraphrase_wrong_hits']} |")
            sm = cs["same_meaning_similarity"]
            out += ["", f"Lowest threshold with no wrong hits: {fmt(cs['lowest_safe_threshold'])}. "
                    f"Highest similarity of a wrong match: {fmt(cs['highest_wrong_similarity'])}. "
                    f"Similarity of same-meaning paraphrases: min {fmt(sm['min'])}, p50 {fmt(sm['p50'])}, "
                    f"max {fmt(sm['max'])}.", ""]

    e = report.get("end_to_end")
    if e:
        c, rp, pp = e["cold"], e["repeat"], e["paraphrase"]
        out += ["## End to end", "",
                f"Provider: {e['provider']}, model: `{env['llm_model']}`. Errors: {e['errors']}.", "",
                *([f"**Incomplete run:** {e['stopped_early']}", ""] if e.get("stopped_early") else []),
                "| Metric | Value |", "| --- | --- |",
                f"| Latency without cache, p50 / p95 | {fmt(c['latency_ms_without_cache']['p50'], ' ms')} / "
                f"{fmt(c['latency_ms_without_cache']['p95'], ' ms')} |",
                f"| Latency of cache hits, p50 / p95 | {fmt(rp['latency_ms_cache_hits']['p50'], ' ms')} / "
                f"{fmt(rp['latency_ms_cache_hits']['p95'], ' ms')} |",
                f"| p50 speed-up from the cache | {fmt(e['speedup_p50'], 'x')} |",
                f"| Cache hit rate on exact repeats | {fmt(rp['cache_hit_rate_pct'], '%')} |",
                f"| Cache hit rate on same-meaning paraphrases | {pp['same_meaning_hits']}/{pp['same_meaning']} "
                f"({fmt(pp['same_meaning_hit_rate_pct'], '%')}) |",
                f"| Wrong cache hits (different question, cached answer served) | "
                f"{len(pp['wrong_cache_hits'])}/{pp['different_meaning']} {pp['wrong_cache_hits'] or ''} |",
                f"| Cache hits during the cold pass | {len(c['unexpected_cache_hits'])} {c['unexpected_cache_hits'] or ''} |",
                f"| Answers containing the expected fact | {fmt(c['answers_with_expected_fact_pct'], '%')} |",
                "| Answers in the question's language | "
                + ", ".join(f"{k}: {fmt(v, '%')}" for k, v in c["answers_in_question_language_pct"].items()) + " |",
                f"| Tokens of the final LLM call, mean | {fmt(c['tokens_final_llm_call']['mean'])} |",
                "",
                "Latency is measured by this script around the whole `/message` request. Tokens count only the final "
                "answer call; the pipeline also makes query-expansion (and, for Hindi/Punjabi, translation) calls "
                "that the API does not report.", ""]
    return "\n".join(out)


# --------------------------------------------------------------------------
def environment(info: Dict[str, Any], questions: List[Dict[str, Any]], provider: Optional[str]) -> Dict[str, Any]:
    from app.core.config import settings
    try:
        import torch
        device = "GPU (CUDA)" if torch.cuda.is_available() else "CPU"
    except Exception:
        device = "unknown"
    langs: Dict[str, int] = {}
    for q in questions:
        langs[q["lang"]] = langs.get(q["lang"], 0) + 1
    return {
        "documents": len(info["documents"]),
        "chunks": sum(d.get("chunk_count") or 0 for d in info.get("versions", [])) or "see worker logs",
        "questions": len(questions),
        "languages": ", ".join(f"{v} {k}" for k, v in langs.items()),
        "embedding_model": settings.EMBEDDING_MODEL_NAME,
        "rerank_model": settings.RERANK_MODEL_NAME,
        "cache_threshold": settings.SEMANTIC_CACHE_THRESHOLD,
        "llm_model": settings.model_for(provider),
        "device": device,
    }


def main(argv: Optional[List[str]] = None, client: Any = None) -> Dict[str, Any]:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mode", choices=["retrieval", "e2e", "all"], default="retrieval",
                    help="retrieval needs no LLM key; e2e and all call the LLM (default: retrieval)")
    ap.add_argument("--base-url", default="http://localhost:8000/api/v1")
    ap.add_argument("--provider", choices=["gemini", "openai", "granite"], default=None,
                    help="LLM provider for end-to-end (default: DEFAULT_LLM_PROVIDER)")
    ap.add_argument("--limit", type=int, default=None, help="only the first N questions (quick try-out)")
    ap.add_argument("--delay", type=float, default=0.0, help="seconds to wait before each chat request (rate limits)")
    ap.add_argument("--retries", type=int, default=2)
    ap.add_argument("--index-timeout", type=float, default=1800)
    ap.add_argument("--keep", action="store_true", help="keep the benchmark documents and chats afterwards")
    ap.add_argument("--out", default=str(HERE / "results"))
    args = ap.parse_args(argv)

    questions = json.loads((HERE / "questions.json").read_text(encoding="utf-8"))["questions"]
    if args.limit:
        questions = questions[: args.limit]

    if client is None:
        import requests
        client = requests.Session()
    api = Api(client, args.base_url)

    started = dt.datetime.now(dt.timezone.utc)
    info = setup(api, HERE / "corpus", args.index_timeout)
    info["versions"] = []
    for d in info["documents"]:
        try:
            info["versions"] += api.call("get", f"/documents/{d['id']}/versions")[:1]
        except Exception:
            pass

    report: Dict[str, Any] = {"started_at": started.strftime("%Y-%m-%d %H:%M UTC"),
                              "environment": environment(info, questions, args.provider)}
    session_ids: List[str] = []
    try:
        if args.mode in ("retrieval", "all"):
            report["retrieval"] = run_retrieval(info["user_id"], questions)
        if args.mode in ("e2e", "all"):
            report["end_to_end"] = run_e2e(api, questions, args.provider, args.retries, args.delay, session_ids)
    finally:
        if not args.keep:
            cleanup(api, info, session_ids)

    out_dir = pathlib.Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = started.strftime("%Y%m%d-%H%M%S") + f"-{args.mode}"
    md = render(report)
    (out_dir / f"{stem}.md").write_text(md, encoding="utf-8")
    (out_dir / f"{stem}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(md)
    log(f"\nSaved {out_dir / (stem + '.md')} and .json")
    return report


if __name__ == "__main__":
    main()
