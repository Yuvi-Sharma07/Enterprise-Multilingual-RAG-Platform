<div align="center">

# Multilingual Document Intelligence Platform

**Ask questions about your company documents in English, Hindi or Punjabi, and get answers with page-level citations.**

[![CI](https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform/actions/workflows/ci.yml/badge.svg)](https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform/actions/workflows/ci.yml)
[![Demo](https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform/actions/workflows/pages.yml/badge.svg)](https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform/actions/workflows/pages.yml)
![Python](https://img.shields.io/badge/Python-3.10-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-2496ED?logo=docker&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green)

[**Live demo**](https://yuvi-sharma07.github.io/Enterprise-Multilingual-RAG-Platform/) · [Features](#features) · [Architecture](#architecture) · [Quick start](#quick-start) · [Benchmark](#benchmark)

</div>

![Chat with cited sources](docs/screenshots/chat.png)

## Overview

A retrieval-augmented generation (RAG) platform for internal documents. Users upload PDFs, Word files, text files and scanned documents. Background workers extract the text (with OCR for scans), split it into chunks, embed it and index it. Questions are answered from those documents only, with links to the exact excerpts used, in the language the question was asked in.

On a [50-question benchmark](#results) in English, Hindi and Punjabi, every answer contained the expected fact and was in the language of the question. Cached answers came back in 122 ms instead of 4.1 s.

The [live demo](https://yuvi-sharma07.github.io/Enterprise-Multilingual-RAG-Platform/) runs the real React frontend against an in-browser mock API with sample data, so it needs no backend. Press **Sign in** (the form is pre-filled) and try one of the suggested questions. The full stack runs locally with Docker Compose.

| Documents and versioning | Telemetry dashboard |
| --- | --- |
| ![Documents](docs/screenshots/documents.png) | ![Telemetry](docs/screenshots/telemetry.png) |
| **Admin: users, roles and audit log** | **Dark mode** |
| ![Admin](docs/screenshots/admin.png) | ![Dark mode](docs/screenshots/chat-dark.png) |

## Features

**Retrieval and answers**
- **Multilingual questions.** Detects Hindi and Punjabi, translates the query to English for retrieval, and answers in the original language.
- **Hybrid search.** Dense vectors (`BAAI/bge-m3` in ChromaDB) and BM25 keyword scores, fused with Reciprocal Rank Fusion.
- **Cross-encoder reranking.** `BAAI/bge-reranker-large` reorders the candidates, and only the best 3–5 chunks go into the prompt.
- **Query expansion.** The LLM writes alternative phrasings to improve recall on the non-streaming endpoint.
- **Cited, streamed answers.** Tokens stream over Server-Sent Events, and every answer links to the page excerpts it used.
- **Several LLM providers.** Google Gemini, OpenAI or IBM watsonx Granite, chosen per question, each with its own configurable model.
- **Per-user semantic cache.** Repeated questions are answered from a vector cache without calling the LLM. Entries are scoped to each user and script, and expire after 24 hours.

**Documents**
- PDF, DOCX and TXT up to 15 MB. Scanned PDF pages fall back to Tesseract OCR.
- Asynchronous ingestion with Celery and Redis, so the API stays responsive during parsing and embedding.
- Versioning: re-uploading a file creates a new version and replaces the old version's chunks and vectors.
- SHA-256 hashes detect duplicate uploads.

**Platform**
- JWT authentication with role-based access (user and admin).
- Admin console: users and roles, all documents, and an audit log.
- Telemetry: queries, latency, token usage, daily activity and answer ratings (thumbs up or down with comments).
- On-demand LLM-as-a-judge scoring of an answer's faithfulness and relevancy.
- Prometheus metrics at `/metrics`. Structured logging and centralised error handling in middleware.
- Responsive UI with light and dark themes, built on a documented design system ([`frontend/DESIGN.md`](frontend/DESIGN.md)).

## Architecture

```mermaid
graph TD
    User([Client Web Browser])
    NGINX[NGINX Reverse Proxy]
    FastAPI[FastAPI Web Server]
    Celery[Celery Async Workers]
    Redis[(Redis: Tasks Broker & Semantic Cache)]
    Postgres[(PostgreSQL: Relational Audit & Metrics)]
    ChromaDB[(ChromaDB: Vector Database)]
    SentenceTransformers[Local HuggingFace embedding/reranker]
    LLMProviders[LLM Provider API: OpenAI / Gemini / Watsonx]

    User -->|HTTPS / SSE| NGINX
    NGINX --> FastAPI
    FastAPI -->|Enqueue Jobs| Redis
    Redis --> Celery
    FastAPI -->|Read/Write SQL| Postgres
    FastAPI -->|Similarity Match| ChromaDB
    FastAPI -->|Query Cache| Redis
    FastAPI -->|Generation| LLMProviders

    Celery -->|DB Write| Postgres
    Celery -->|Add Vectors| ChromaDB
    Celery -->|Local Inference| SentenceTransformers
```

**Question flow** (`POST /api/v1/chat/sessions/{id}/message`, or `/message/stream` for streaming):

1. Look up the question in the user's semantic cache. On a hit, return the cached answer.
2. Detect the language. Hindi and Punjabi queries are translated to English for retrieval.
3. Expand the query into alternative phrasings (non-streaming endpoint only).
4. Retrieve 7 candidates per query with hybrid search: dense vectors plus BM25, fused with RRF.
5. Rerank with the cross-encoder and keep the top 5 (top 3 when streaming).
6. Generate the answer from that context with the chosen LLM, in the question's language.
7. Store the answer in the cache, save the message with its sources, and log latency and tokens.

**Ingestion flow:** upload → stored on a shared volume → Celery task → text extraction (OCR fallback) → sentence-aware chunking → embeddings → ChromaDB + PostgreSQL → document marked ready.

### Project structure

```
backend/
  app/
    api/v1/          REST endpoints: auth, documents, chat, analytics, admin
    core/            settings, database, security, logging, middleware
    models/          SQLAlchemy models
    schemas/         Pydantic request and response models
    repositories/    data access (repository pattern)
    services/        document processing, embeddings, LLM providers, RAG engine, cache
    retriever/       hybrid dense + BM25 retrieval with RRF
    reranker/        cross-encoder reranking
    vector_store/    vector store interface and ChromaDB implementation
    evaluation/      LLM-as-a-judge evaluator
    workers/         Celery ingestion tasks
  benchmark/         corpus, 50 questions and the benchmark script
frontend/
  src/components/    Chat, Documents, Telemetry, Admin, Auth
  src/demo/          in-browser mock API and sample data for the demo build
docs/screenshots/    images used in this README
```

## Tech stack

| Layer | Technologies |
| --- | --- |
| API | Python 3.10, FastAPI, Pydantic v2, SQLAlchemy 2, JWT (python-jose), bcrypt |
| Retrieval | ChromaDB, sentence-transformers (`bge-m3`, `bge-reranker-large`), rank-bm25, langdetect |
| LLMs | Google Gemini, OpenAI, IBM watsonx Granite |
| Ingestion | Celery, Redis, PyMuPDF, python-docx, Tesseract OCR |
| Data | PostgreSQL 15, Redis 7, ChromaDB 0.5 |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts |
| Operations | Docker Compose, NGINX, Prometheus metrics, GitHub Actions, GitHub Pages |

## Quick start

**Prerequisites:** Docker with Docker Compose, about 8 GB of free RAM for the embedding and reranker models, and an API key for at least one LLM provider.

```bash
git clone https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform.git
cd Enterprise-Multilingual-RAG-Platform
```

Create a `.env` file in the project root:

```env
JWT_SECRET=a_long_random_secret          # required, e.g. openssl rand -hex 32
ADMIN_PASSWORD=choose_an_admin_password
POSTGRES_PASSWORD=choose_a_db_password
GEMINI_API_KEY=your_gemini_key           # and/or OPENAI_API_KEY, IBM_GRANITE_API_KEY + IBM_GRANITE_PROJECT_ID
```

Start everything:

```bash
docker compose up --build
```

| Service | URL |
| --- | --- |
| Web app | http://localhost/ |
| API docs (Swagger) | http://localhost/docs |
| Prometheus metrics | http://localhost/metrics |

Sign in as `admin@ragplatform.com` with your `ADMIN_PASSWORD`. If you didn't set one, a random password is generated on first start and printed in the `web` container logs. The first upload downloads the embedding model, so it takes a few minutes.

**Frontend only, with sample data** (no backend needed):

```bash
cd frontend && npm install && VITE_DEMO_MODE=true npm run dev
```

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | none, required | Signs access tokens |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@ragplatform.com` / random | Admin account created on first start |
| `POSTGRES_PASSWORD` | `password` | Database password |
| `DEFAULT_LLM_PROVIDER` | `gemini` | `gemini`, `openai` or `granite` |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model used for Gemini |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model used for OpenAI |
| `GRANITE_MODEL` | `ibm/granite-3-8b-instruct` | Model used for watsonx Granite |
| `GEMINI_API_KEY`, `OPENAI_API_KEY` | none | Provider keys |
| `IBM_GRANITE_API_KEY`, `IBM_GRANITE_PROJECT_ID` | none | watsonx credentials |

Providers retire models over time. If generation fails with a model error, set the model variables to a current model name.

## API

All endpoints are under `/api/v1` and documented interactively at `/docs`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login` |
| Documents | `POST /documents/upload`, `GET /documents/`, `GET /documents/{id}/versions`, `DELETE /documents/{id}` |
| Chat | `POST /chat/sessions`, `GET /chat/sessions`, `GET /chat/sessions/{id}/messages`, `POST /chat/sessions/{id}/message`, `POST /chat/sessions/{id}/message/stream` (SSE), `DELETE /chat/sessions/{id}`, `POST /chat/messages/{id}/feedback` |
| Analytics | `GET /analytics/dashboard` (admin), `POST /analytics/messages/{id}/evaluate` (message owner or admin) |
| Admin | `GET /admin/users`, `PUT /admin/users/{id}/role`, `GET /admin/documents`, `GET /admin/audit-logs` |

## Benchmark

[`backend/benchmark`](backend/benchmark/README.md) measures the real pipeline on four sample documents and 50 questions (40 English, 5 Hindi, 5 Punjabi) with known answers:

- **Retrieval:** hit@k and MRR for dense-only, hybrid and hybrid + reranker search; prompt size with 7 chunks against the top 5 or top 3; latency of each step.
- **End to end:** latency with and without the semantic cache, cache hit rate on repeats and paraphrases, wrong cache hits on look-alike questions, and whether answers contain the expected fact in the right language.

```bash
docker compose exec web python -m benchmark.run              # retrieval only, no API key needed
docker compose exec web python -m benchmark.run --mode all --delay 10   # full benchmark, uses your LLM key
```

Reports are saved to `backend/benchmark/results/` as Markdown and JSON.

### Results

One full run on 15 December 2026: Docker Desktop on a Windows laptop, CPU only, `gemini-3.5-flash-lite` on the Gemini free tier. Full report: [`backend/benchmark/RESULTS.md`](backend/benchmark/RESULTS.md).

| Metric | Result |
| --- | --- |
| Answers containing the expected fact | **100%** (50 of 50) |
| Answers in the question's language | **100%** in English, Hindi and Punjabi |
| Retrieval hit@3: dense / hybrid / hybrid + reranker | 100% / 96% / 98% |
| End-to-end latency without cache, p50 / p95 | 4.1 s / 11.3 s |
| Cached answer latency, p50 / p95 | **122 ms** / 198 ms (33.7x faster at p50) |
| Wrong cache hits on look-alike questions | **0 of 6** (2 of 6 at the earlier 0.85 threshold) |
| Prompt context with the top 5 / top 3 reranked chunks | 28.6% / 56.8% fewer tokens than all 7 candidates |
| Search latency p50: dense / hybrid; reranking 7 chunks | 66 ms / 67 ms; 953 ms |

What the numbers show:

- **Retrieval is near its ceiling on this corpus.** With 73 clean chunks, dense search alone puts the right chunk in the top 3 for every question. Hybrid search and reranking do not raise the hit rate here (dense hit@1 is 94% against 92%). Keyword matching should matter more on larger corpora with exact terms such as policy codes and part numbers, but this benchmark does not show that. What reranking does deliver here is a smaller prompt: keeping only the top 3 chunks still has the right one 98% of the time.
- **The benchmark found two cache bugs, both fixed.** In the first full run, Hindi and Punjabi questions were answered with cached English or Hindi answers to the same question, which caused every wrong-language answer (Hindi 80%, Punjabi 60%). Two look-alike questions also got another question's cached answer. See [Design decisions](#design-decisions).
- **The cache only serves near-identical questions.** Exact repeats hit 100%; same-meaning paraphrases hit 0 of 9 at the strict threshold.

## Design decisions

**Celery and Redis for ingestion.** Parsing, OCR and embedding are slow, CPU-heavy jobs. Running them in background workers keeps the API responsive, and the workers can scale separately.

**Reciprocal Rank Fusion.** Cosine similarity lies in [0, 1] and BM25 scores are unbounded, so adding the raw scores needs constant tuning. RRF combines the *ranks* instead (weighted `1 / (60 + rank)`), which is robust without calibration.

**Reranking before generation.** A cross-encoder reads the question and each chunk together, so it judges relevance better than either retriever on its own. Passing only the best few chunks keeps prompts short.

**Server-Sent Events.** Answers stream one way, from server to client. SSE runs over plain HTTP, works through proxies and load balancers, and avoids WebSocket connection state.

**Per-user, per-script semantic cache.** The cache key includes the user, so one user can never be served an answer built from another user's documents. Lookups are also limited to questions in the same script (Latin, Devanagari or Gurmukhi): bge-m3 embeds a question and its translation almost identically, so without this a Punjabi question could be answered with a cached English or Hindi answer.

**Strict cache threshold (0.98).** The benchmark replays cache lookups at several thresholds. Same-meaning paraphrases score 0.75–0.90 against the original question, while a look-alike question with a different answer scores up to 0.965. No threshold catches the paraphrases without also serving the wrong answer, so the cache only answers near-identical questions. A missed cache hit costs one LLM call; a wrong hit gives the user a wrong answer.

**Swappable vector store.** Vector operations go through a `BaseVectorStore` interface, so ChromaDB can be replaced by Qdrant, Pinecone or Milvus with a new subclass.

<details>
<summary><b>Database schema</b></summary>

### `users`
- `id` (UUID, Primary Key)
- `email` (String, Unique, Index)
- `hashed_password` (String)
- `full_name` (String)
- `role` (String, default "user" - RBAC: admin/user)
- `is_active` (Boolean)
- `created_at` / `updated_at` (DateTime)

### `documents`
- `id` (UUID, Primary Key)
- `user_id` (FK to `users.id`)
- `name` (String)
- `file_type` (String)
- `file_hash` (String, Index - SHA-256 for duplication detection)
- `latest_version` (Integer)
- `status` (String - processing/completed/failed)
- `error_message` (Text, Nullable)
- `created_at` / `updated_at` (DateTime)

### `document_versions`
- `id` (UUID, Primary Key)
- `document_id` (FK to `documents.id`)
- `version_number` (Integer)
- `file_path` (String)
- `file_size` (Integer, bytes)
- `chunk_count` (Integer)
- `created_at` (DateTime)

### `document_chunks`
- `id` (UUID, Primary Key)
- `document_id` (FK to `documents.id`)
- `version_id` (FK to `document_versions.id`)
- `chunk_index` (Integer)
- `content` (Text)
- `token_count` (Integer)
- `language` (String)
- `metadata_json` (JSONB)
- `vector_chunk_id` (String, maps to ChromaDB ID)
- `created_at` (DateTime)

### `chat_sessions`
- `id` (UUID, Primary Key)
- `user_id` (FK to `users.id`)
- `title` (String)
- `created_at` / `updated_at` (DateTime)

### `chat_messages`
- `id` (UUID, Primary Key)
- `session_id` (FK to `chat_sessions.id`)
- `sender` (String - user/ai)
- `content` (Text)
- `query_translation` (Text, Nullable)
- `retrieved_chunks` (JSONB, citations history)
- `tokens_used` / `response_time_ms` (Integer)
- `llm_provider` / `llm_model` (String)
- `created_at` (DateTime)

### `feedbacks`
- `id` (UUID, Primary Key)
- `message_id` (FK to `chat_messages.id`, Unique)
- `rating` (Integer - +1 for thumbs up, -1 for thumbs down)
- `comment` (Text, Nullable)
- `created_at` (DateTime)

### `analytics_events`
- `id` (UUID, Primary Key)
- `user_id` (FK to `users.id`, Nullable)
- `event_type` (String - query/upload/login)
- `latency_ms` / `token_count` (Integer)
- `metadata_json` (JSONB)
- `timestamp` (DateTime)

</details>

## Continuous integration

- **CI** (`.github/workflows/ci.yml`): compiles and lints the backend with pyflakes, runs an import smoke test, builds the frontend, and builds both Docker images.
- **Demo** (`.github/workflows/pages.yml`): builds the frontend in demo mode and publishes it to GitHub Pages on every push to `main`.

## Production notes

The Compose file is set up for development: the frontend runs the Vite dev server, and the source code is mounted into the containers. Before a production deployment:

- build static frontend assets and serve them from NGINX
- terminate HTTPS and restrict CORS
- keep PostgreSQL, Redis and ChromaDB off public ports and set a Redis password
- add database migrations (for example with Alembic)
- move uploads to object storage shared by the API and the workers

## Author

**Yuvraj Sharma** · [GitHub](https://github.com/Yuvi-Sharma07)

## License

Released under the [MIT License](LICENSE).
