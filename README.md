# Multilingual Document Intelligence & RAG Platform

Upload company documents (PDF, Word, scanned files) and ask questions about them in **English, Hindi or Punjabi**. Answers are grounded in your files, cite the exact pages they came from, and stream in as they are written.

**[Try the live demo →](https://yuvi-sharma07.github.io/Enterprise-Multilingual-RAG-Platform/)** No sign-up: the login is pre-filled. The demo is the real React frontend running on sample data in your browser; the full stack below runs with Docker Compose.

![Chat with cited sources](docs/screenshots/chat.png)

| Documents and versioning | Telemetry dashboard |
| --- | --- |
| ![Documents](docs/screenshots/documents.png) | ![Telemetry](docs/screenshots/telemetry.png) |
| **Admin: users, roles and audit log** | **Dark mode** |
| ![Admin](docs/screenshots/admin.png) | ![Dark mode](docs/screenshots/chat-dark.png) |

<p align="center"><img src="docs/screenshots/mobile.png" width="300" alt="Mobile layout"></p>

### What it does

- **Multilingual questions.** Detects Hindi and Punjabi, translates the query for retrieval, and answers in the language you asked in.
- **Hybrid retrieval.** Dense vectors (`BAAI/bge-m3` in ChromaDB) and BM25 keyword search, fused with Reciprocal Rank Fusion, then reranked by a cross-encoder.
- **Cited answers.** Every answer links to the page excerpts it used.
- **Background ingestion.** Celery workers parse PDF, DOCX and TXT (with OCR for scans), chunk, embed and index them. Re-uploading a file creates a new version and replaces the old vectors.
- **Several LLM providers.** Google Gemini, OpenAI or IBM Granite, chosen per question; answers stream over Server-Sent Events.
- **Per-user semantic cache.** Similar repeat questions are answered from a vector cache, scoped to each user.
- **Admin and telemetry.** Role-based access, audit log, token and latency metrics, thumbs up/down feedback, Prometheus metrics.

### Tech stack

**Backend:** Python, FastAPI, SQLAlchemy 2, PostgreSQL, Redis, Celery, ChromaDB, sentence-transformers, JWT auth
**Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts
**Infrastructure:** Docker Compose, NGINX, GitHub Actions (CI and the GitHub Pages demo)

### Run it yourself

```bash
git clone https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform.git
cd Enterprise-Multilingual-RAG-Platform
```

Then follow [Installation & Getting Started](#4-installation--getting-started). To measure retrieval quality, latency and the cache on your own machine, see the [benchmark](backend/benchmark/README.md). To run only the demo frontend locally:

```bash
cd frontend && npm install && VITE_DEMO_MODE=true npm run dev
```

---

## 1. System Architecture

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

- **Clean Architecture Layers:**
  - `app/api/`: Routing endpoints with validation and RBAC.
  - `app/services/`: Pure business logic (document parsing, embedding, retrieval, RAG, cache).
  - `app/repositories/`: Repository Pattern isolating PostgreSQL data operations.
  - `app/models/`: SQLAlchemy schema mapping models.
  - `app/schemas/`: Pydantic input/output schemas.
  - `app/vector_store/`: Abstract swappable interface for vector databases.
  - `app/workers/`: Celery task configurations.

---

## 2. Relational Database Schema

The database uses PostgreSQL mapped via SQLAlchemy 2.0:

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

---

## 3. Advanced RAG Mechanics

### Swappable Vector Database
All vector database actions are bound to the `BaseVectorStore` interface class (`app/vector_store/base.py`). ChromaDB is current base wrapper, but it can be swapped to Qdrant, Pinecone, or Milvus by subclassing `BaseVectorStore` and injecting the alternative singleton into the application dependency container.

### Hybrid Retrieval & Reciprocal Rank Fusion (RRF)
To balance keyword relevance with contextual meaning:
1. **Dense Query Search:** Generates query vectors using HuggingFace's `BAAI/bge-m3` embedding model, querying ChromaDB to fetch candidate chunks.
2. **Sparse BM25 Search:** Fetches text corpuses from the PostgreSQL candidate subset (or the entire user document context), tokenizes them, runs BM25 matching, and scores candidates.
3. **Fusing:** Combines scores via Reciprocal Rank Fusion (RRF) to eliminate score range scaling problems:
   $$RRF\_Score = w_{dense} \cdot \frac{1}{60 + Rank_{dense}} + (1 - w_{dense}) \cdot \frac{1}{60 + Rank_{sparse}}$$

### Cross-Encoder Reranking
Retrieved chunks are concatenated with the query and passed to a cross-encoder model (`BAAI/bge-reranker-large`). The model produces a relevance score, and candidate chunks are reordered, returning only the top-N results to minimize context size.

### Multilingual Support & Translation Flow
- **Language Detection:** Recognizes incoming query languages (English, Hindi, Punjabi) via `langdetect`.
- **Query Translation:** Translates non-English queries to English using a fast LLM call for vector retrieval.
- **Answer Synthesis:** Instructs the generator LLM to answer in the user's original language, using the retrieved contexts.

### Semantic Caching
Queries are embedded and looked up in a separate ChromaDB collection `semantic_cache`. If a cached query is found with a cosine similarity at or above the threshold ($\geq 0.85$) and has not expired (via PostgreSQL TTL), the response is returned instantly without hitting the LLMs.

---

## 4. Installation & Getting Started

### Prerequisites
- Docker & Docker Compose
- API Keys for OpenAI, Google Gemini, or IBM Watsonx

### Local Deployment with Docker Compose
1. Clone the repository and navigate to the directory:
   ```bash
   git clone https://github.com/Yuvi-Sharma07/Enterprise-Multilingual-RAG-Platform.git
   cd Enterprise-Multilingual-RAG-Platform
   ```
2. Create a `.env` file in the root (`JWT_SECRET` is required, e.g. from `openssl rand -hex 32`):
   ```env
   JWT_SECRET=a_long_random_secret
   ADMIN_PASSWORD=choose_an_admin_password
   POSTGRES_PASSWORD=choose_a_db_password
   OPENAI_API_KEY=your_openai_key
   GEMINI_API_KEY=your_gemini_key
   IBM_GRANITE_API_KEY=your_watsonx_api_key
   IBM_GRANITE_PROJECT_ID=your_watsonx_project_id
   # Optional: which provider to use by default, and the model for each one.
   # Providers retire models, so check their model lists if calls fail.
   DEFAULT_LLM_PROVIDER=gemini
   GEMINI_MODEL=gemini-2.5-flash-lite
   OPENAI_MODEL=gpt-4o-mini
   GRANITE_MODEL=ibm/granite-3-8b-instruct
   ```
3. Run the orchestration containers:
   ```bash
   docker-compose up --build
   ```
4. Access the services:
   - **Frontend App:** `http://localhost/` (Routed via NGINX proxy to React on port 3000)
   - **FastAPI API Docs (Swagger UI):** `http://localhost/docs`
   - **Prometheus Metrics:** `http://localhost/metrics`
   - **Admin Login:**
     - **Email:** `admin@ragplatform.com` (override with `ADMIN_EMAIL`)
     - **Password:** the `ADMIN_PASSWORD` from your `.env`. If you left it unset, a random password is generated on first startup and printed in the `web` container logs.

---

## 5. System Design Interview Explanation

### Why Celery + Redis?
Large file parsing, OCR generation, and vector indexing are high-latency CPU operations. Running them synchronously in a FastAPI thread pools block requests and crash the application. Offloading these tasks to Celery background workers with Redis ensures that the web server remains responsive.

### Why Reciprocal Rank Fusion (RRF)?
Different search models yield scores in incompatible ranges (e.g. Cosine Similarity is $[0, 1]$, while BM25 is $[0, \infty)$). Directly scaling or summing these raw scores is fragile and requires constant tuning. RRF uses the *rank* (position) of the chunks in each retrieval list, making the fusion score robust and parameter-free.

### Why Server-Sent Events (SSE) over WebSockets?
WebSockets are bi-directional and require stateful protocol upgrades, which adds complexity and makes scaling (e.g. behind load balancers) harder. Since RAG chats only require standard JSON requests and one-way streaming responses, Server-Sent Events (SSE) provide a simpler, native, and highly reliable streaming solution.

---

## 6. Highlights

- **Hybrid retrieval with reranking.** Dense `BAAI/bge-m3` vectors and BM25 keyword scores are fused with Reciprocal Rank Fusion, then a cross-encoder (`BAAI/bge-reranker-large`) reranks the candidates so only the top 3–5 chunks go into the prompt.
- **Per-user semantic cache.** Questions are embedded and matched against earlier ones in ChromaDB (cosine similarity ≥ 0.85, 24-hour TTL); a close enough match is answered without calling the LLM.
- **Analytics and evaluation.** A dashboard shows token usage, latency and thumbs-up/down feedback, and an on-demand LLM-as-a-judge endpoint scores an answer's faithfulness and relevancy.
