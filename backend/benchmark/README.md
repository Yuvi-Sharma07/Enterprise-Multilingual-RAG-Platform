# Benchmark

Measures the real pipeline (same database, vector store, models and settings as the app) on a fixed set of documents and questions with known answers, so you can quote numbers you actually measured.

## What's in here

- `corpus/`: four sample company documents (employee handbook, travel policy, vendor agreement, IT security rules).
- `questions.json`: 50 questions (40 English, 5 Hindi, 5 Punjabi). Each lists the fact the answer depends on. 15 have a paraphrase: 9 mean the same thing, and 6 look similar but have a different answer.
- `run.py`: the benchmark.

## Run it

Start the stack first (`docker compose up --build`), then in another terminal:

```bash
# Part 1 only: retrieval quality, prompt size and search latency. No LLM key needed.
docker compose exec web python -m benchmark.run

# Parts 1 and 2: also full answers through the API. Needs an LLM key in .env.
docker compose exec web python -m benchmark.run --mode all --delay 10
```

Useful options:

| Option | What it does |
| --- | --- |
| `--provider gemini\|openai\|granite` | Which LLM to use for part 2 (default: `DEFAULT_LLM_PROVIDER`) |
| `--limit 10` | Only the first 10 questions, for a quick try-out |
| `--delay 10` | Wait 10 seconds before each chat request, to stay under free-tier per-minute limits |
| `--keep` | Keep the benchmark documents and chats afterwards (they are deleted by default) |

Each run creates a new user, so the cache starts empty and your own documents are untouched. The first run downloads the embedding and reranker models (a few GB), so indexing can take several minutes.

Part 2 sends 115 chat requests. Each one that misses the cache makes 2–3 LLM calls (query expansion, translation for Hindi and Punjabi, and the answer); cache hits make none. Expect roughly 140–250 LLM calls in total. Check your provider's limits before a full run. On the Gemini free tier, for example, some models allow only 20 requests a day, which runs out after about 9 questions; `gemini-3.5-flash-lite` (the default) allows 15 a minute and 500 a day, enough for a full run with `--delay 10`. Your limits are listed in Google AI Studio under Usage → Rate limits.

If the provider keeps refusing requests, the benchmark waits a minute before retrying, stops after 5 failed questions in a row, and still writes a report for the questions answered so far.

Results are printed and saved to `benchmark/results/<timestamp>.md` and `.json`.

## What it measures

**Part 1, retrieval.** For each question, the rank of the first retrieved chunk that contains the expected fact, for three methods: dense vectors only, hybrid search (dense + BM25 fused with Reciprocal Rank Fusion), and hybrid search plus the cross-encoder reranker. Reported as hit@1/3/5/7 and MRR. It also reports the prompt context size for 7 chunks against the top 5 and top 3 after reranking, and the time each step takes. Hindi and Punjabi questions are searched with their English translation from `questions.json`, as the pipeline does after its translation step.

It also replays the semantic cache lookups of Part 2 offline, with the cache's own embedding and script scoping, at thresholds from 0.80 to 0.98. For each threshold it counts collisions (a question answered from an earlier, different question's entry), same-meaning paraphrases that hit, and different-meaning paraphrases that wrongly hit, and reports the lowest threshold with no wrong hits. This needs no LLM key, so it is the cheap way to tune `SEMANTIC_CACHE_THRESHOLD`.

**Part 2, end to end**, through `POST /chat/sessions/{id}/message`:

1. Every question once, with an empty cache: latency, tokens, whether the answer contains the expected fact, and whether it is in the question's language.
2. The same questions again: cache hit rate and the latency of cache hits.
3. The paraphrases: how many same-meaning paraphrases hit the cache, and how many different-meaning ones wrongly get a cached answer.

## Reading the numbers honestly

- The corpus is small (4 documents) and the questions were written with the documents in view, so retrieval scores will be higher than on real company data. Say "on a 50-question benchmark" when you quote them.
- The exact-repeat hit rate is close to 100% by design. The real-world hit rate depends on how often your users ask similar questions, which this benchmark can't know. The paraphrase rows, and especially **wrong cache hits**, are the more useful cache numbers.
- Token counts cover only the final answer call. The API doesn't report the query-expansion and translation calls.
- Latency depends on your machine (CPU or GPU), the provider and the network. The report records the device.
