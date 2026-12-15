# Benchmark results, 15 December 2026

Full run of `python -m benchmark.run --mode all --delay 10`, as printed by the script. Setup: Docker Desktop on a Windows laptop (WSL2), CPU only, `gemini-3.5-flash-lite` on the Gemini free tier. Latency depends on the machine and on the LLM provider's load, so treat the latency numbers as one sample, not a guarantee.

---

# RAG benchmark, 2026-12-15 03:44 UTC

- Corpus: 4 documents, 73 chunks; 50 questions (40 en, 5 hi, 5 pa)
- Embedding model: `BAAI/bge-m3`; reranker: `BAAI/bge-reranker-large`; device: CPU
- Candidates retrieved: 7; semantic cache threshold: 0.98

## Retrieval

Share of questions where a chunk containing the expected fact is in the top k.

| Method | hit@1 | hit@3 | hit@5 | hit@7 | MRR@7 |
| --- | --- | --- | --- | --- | --- |
| dense only | 94.0% | 100.0% | 100.0% | 100.0% | 0.97 |
| hybrid (dense + BM25, RRF) | 92.0% | 96.0% | 98.0% | 98.0% | 0.945 |
| hybrid + reranker | 92.0% | 98.0% | 98.0% | 98.0% | 0.95 |

Prompt context size (tokens):

| Context | mean | p50 | p95 |
| --- | --- | --- | --- |
| 7 chunks (no reranking) | 352.6 | 354 | 391 |
| top 5 after reranking (/message) | 251.9 | 252 | 276 |
| top 3 after reranking (/message/stream) | 152.2 | 152 | 171 |

top 5 after reranking (/message): 28.6% fewer context tokens than all 7 chunks.

top 3 after reranking (/message/stream): 56.8% fewer context tokens than all 7 chunks.

| Step | mean ms | p50 ms | p95 ms |
| --- | --- | --- | --- |
| dense search | 67.0 | 65.6 | 84.4 |
| hybrid search | 68.7 | 66.6 | 75.7 |
| reranking 7 chunks | 962.9 | 952.7 | 1037.2 |

## Semantic cache threshold

Cache lookups replayed offline with the cache's embedding, for each threshold. A collision is a question answered from an earlier, different question's cache entry.

| Threshold | collisions (of 50) | same-meaning paraphrases hit (of 9) | wrong paraphrase hits (of 6) |
| --- | --- | --- | --- |
| 0.8 | 2 | 4 | 2 |
| 0.85 | 0 | 1 | 2 |
| 0.88 | 0 | 1 | 1 |
| 0.9 | 0 | 0 | 1 |
| 0.92 | 0 | 0 | 1 |
| 0.93 | 0 | 0 | 1 |
| 0.94 | 0 | 0 | 1 |
| 0.95 | 0 | 0 | 1 |
| 0.96 | 0 | 0 | 1 |
| 0.97 | 0 | 0 | 0 |
| 0.98 | 0 | 0 | 0 |

Lowest threshold with no wrong hits: 0.97. Highest similarity of a wrong match: 0.9648. Similarity of same-meaning paraphrases: min 0.7549, p50 0.7934, max 0.8966.

## End to end

Provider: default, model: `gemini-3.5-flash-lite`. Errors: {'cold': 0, 'repeat': 0, 'paraphrase': 0}.

| Metric | Value |
| --- | --- |
| Latency without cache, p50 / p95 | 4102.8 ms / 11346.9 ms |
| Latency of cache hits, p50 / p95 | 121.9 ms / 198.1 ms |
| p50 speed-up from the cache | 33.7x |
| Cache hit rate on exact repeats | 100.0% |
| Cache hit rate on same-meaning paraphrases | 0/9 (0.0%) |
| Wrong cache hits (different question, cached answer served) | 0/6  |
| Cache hits during the cold pass | 0  |
| Answers containing the expected fact | 100.0% |
| Answers in the question's language | en: 100.0%, hi: 100.0%, pa: 100.0% |
| Tokens of the final LLM call, mean | 417.2 |

Latency is measured by this script around the whole `/message` request. Tokens count only the final answer call; the pipeline also makes query-expansion (and, for Hindi/Punjabi, translation) calls that the API does not report.
