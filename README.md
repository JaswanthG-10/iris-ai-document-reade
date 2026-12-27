# Iris AI — Multi-Agent Document Intelligence Platform

**Iris AI** is a multi-tenant, multi-agent document intelligence and RAG platform built with **FastAPI**, **React + TypeScript**, **ChromaDB**, **PyMuPDF / pypdf + Tesseract OCR**, and **Google Gemini**.

It combines an intent-routing **Orchestrator Agent** with specialised agents for **Document Extraction**, **OCR**, **Research & Retrieval**, **Analysis**, **Summarization**, **Comparison**, and **Citation Verification**.

---

## Multi-Agent Architecture

- **Orchestrator Agent** (`backend/app/agents/orchestrator.py`) — classifies user intent, builds a minimal execution plan (avoiding unnecessary agents), executes the state graph with timeouts, retries, and cooperative cancellation, and synthesizes the final response.
- **Document Extraction Agent** (`extraction_agent.py`) — extracts PDF/DOCX/TXT metadata, page counts, headings, and table-like lines; reuses existing indexed chunks when available and runs multi-document inspection in parallel.
- **OCR Agent** (`ocr_agent.py`) — skips automatically when text extraction succeeds; runs Tesseract OCR only on scanned/image-only pages and reports quality warnings/unavailability honestly.
- **Research & Retrieval Agent** (`research_agent.py`) — searches ChromaDB via `RetrievalService` with strict tenant isolation, balanced multi-doc retrieval, and lexical fallback when embeddings are unavailable.
- **Analysis Agent** (`analysis_agent.py`) — identifies patterns, trends, contradictions, and explanations while explicitly separating verifiable facts from interpretations.
- **Summarization Agent** (`summarization_agent.py`) — supports `executive`, `short`, `detailed`, `section_wise`, `key_findings`, `definitions`, `action_items`, and `study_notes` modes.
- **Comparison Agent** (`comparison_agent.py`) — compares multiple documents across methodologies, findings, metrics, similarities, differences, and conflicts, producing structured comparison matrices.
- **Verification Agent** (`verification_agent.py`) — deterministically validates citations, chunk IDs, document ownership, and page references against SQL records, flagging fabricated or insufficient evidence.

**Orchestration Decision:** `langgraph` is not currently installed in the deployment environment, so the platform uses a lightweight, typed, LangGraph-inspired state graph under `backend/app/orchestration/` (`state.py`, `router.py`, `graph.py`, `workflow.py`) paired with a provider-agnostic `LLMProvider` abstraction (`backend/app/services/llm_provider.py`, backed by `GeminiLLMProvider`).

### Multi-Agent Workflow APIs

- `POST /api/v1/workflows` — launch a multi-agent workflow (`202 Accepted` async background execution by default, or `run_sync: true` for inline `200 OK` result)
- `GET /api/v1/workflows` — list recent workflows owned by the authenticated user
- `GET /api/v1/workflows/{workflow_id}` — live workflow progress and per-agent task statuses
- `GET /api/v1/workflows/{workflow_id}/result` — full synthesized result, verified citations, comparison table, and verification report
- `POST /api/v1/workflows/{workflow_id}/cancel` — cooperative cancellation for active workflows

---

## Key Features

- **Multi-User Workspace Isolation**: Strict authenticated ownership across documents, chunks, vector searches, summarization, and conversations.
- **Resilient PDF & OCR Extraction**: Extracts text-based, scanned/image-only, and mixed PDFs with 1-indexed page preservation, SHA-256 image OCR caching, configurable file-size/page-count limits, and explicit OCR availability checks.
- **Hierarchical Map-Reduce Summarization**: Summarizes entire short and long PDFs in token-bounded batches (`POST /api/v1/documents/{doc_id}/summarize` and `POST /api/v1/documents/summarize`), validating every citation against real chunks/pages and surfacing explicit provider errors without fake fallbacks.
- **Grounded RAG & Vector Management**: Dimension-validated Gemini embeddings with rate-limit retries, ChromaDB metadata indexing, balanced multi-document retrieval, explicit opt-in LLM reranking (`RERANKING_ENABLED`), verified vector deletion, and orphan reconciliation (`POST /api/v1/documents/reconcile-vectors`).
- **Full-Stack Diagnostics**: Live `/api/v1/health` checks covering database, disk, ChromaDB, embedding/generation configuration, and OCR availability.

---

## Setup Guide

### Prerequisites

- **Python** 3.11+
- **Node.js** 20+ and **npm**
- **Tesseract OCR** system binary (required for scanned PDFs; e.g., `apt install tesseract-ocr` on Debian/Ubuntu or UB-Mannheim Tesseract on Windows)
- **Google Gemini API Key** (`GEMINI_API_KEY`) for embeddings, summarization, and grounded answer generation

### 1. Clone & Configure Environment

```bash
git clone https://github.com/JaswanthG-10/iris-ai-document-reade.git
cd iris-ai-document-reade
cp backend/.env.example backend/.env
```

Edit `backend/.env` and set a strong `SECRET_KEY` (e.g., `openssl rand -hex 32`) and your `GEMINI_API_KEY`.

### 2. Backend Setup (Local Development)

```bash
cd backend
python -m venv venv
# Windows (PowerShell): .\venv\Scripts\Activate.ps1
# (If script execution is blocked: Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned)
# macOS/Linux: source venv/bin/activate
pip install -r requirements-dev.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

For production installs without test dependencies, use `pip install -r requirements.txt`.

API documentation is available at `http://localhost:8000/docs`.

### 3. Frontend Setup (Local Development)

```bash
cd frontend
npm install
npm run dev -- --port 5176
```

Vite proxies `/api` requests to `http://127.0.0.1:8000`. Open `http://localhost:5176`.

---

## Environment Variables

See [`backend/.env.example`](backend/.env.example) and [`.env.example`](.env.example) for all options:

| Variable | Description | Default |
|---|---|---|
| `ENVIRONMENT` | Runtime environment (`development` or `production`; production enforces non-default `SECRET_KEY` and strict CORS) | `development` |
| `SECRET_KEY` | JWT signing key (required non-default value in production) | — |
| `GEMINI_API_KEY` | Google Gemini API key for embeddings & generation | `""` |
| `DATABASE_URL` | SQLAlchemy connection string (PostgreSQL recommended in prod) | `sqlite:///./documind.db` |
| `UPLOAD_DIR` | Directory for uploaded files | `uploads` |
| `CHROMA_PERSIST_DIR` | Local ChromaDB storage directory | `chroma_db` |
| `CHROMA_HOST` / `CHROMA_PORT` | Optional remote ChromaDB server host & port | `""` / `8000` |
| `MAX_FILE_SIZE_MB` | Maximum upload size in MB | `20` |
| `MAX_PDF_PAGES` | Maximum pages allowed per PDF | `500` |
| `OCR_ENABLED` | Enable Tesseract OCR for scanned/mixed PDFs | `true` |
| `TESSERACT_CMD` | Explicit path to `tesseract` binary if not on `PATH` | `""` |
| `LLM_MODEL_NAME` | Gemini model used for generation & summarization | `gemini-2.0-flash` |
| `GEMINI_EMBEDDING_MODEL` | Gemini embedding model | `text-embedding-004` |
| `EMBEDDING_DIMENSIONALITY` | Expected embedding vector dimension | `768` |
| `RERANKING_ENABLED` | Enable explicit Gemini passage reranking | `false` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | localhost origins |
| `CORS_ORIGIN_REGEX` | Optional explicit CORS origin regex | `""` |

---

## Deployment Guide

### Persistent Containerized Deployment (Recommended: Docker Compose)

This application stores relational metadata, uploaded files, and vector embeddings. **Do not deploy stateful SQLite/local ChromaDB on ephemeral serverless `/tmp` storage** (such as Vercel Functions) for production workloads—use persistent containers or managed services.

1. Copy `.env.example` to `.env` at the repository root and fill in `SECRET_KEY`, `POSTGRES_PASSWORD`, `GEMINI_API_KEY`, and `CORS_ORIGINS`.
2. Start PostgreSQL, FastAPI (with Tesseract OCR installed), and Nginx:

```bash
docker compose up --build -d
```

The compose stack provisions:
- `db`: PostgreSQL 16 with persistent `postgres_data` volume
- `backend`: FastAPI + `tesseract-ocr` with persistent `backend_uploads` and `backend_chroma` volumes
- `frontend`: Nginx serving the built Vite SPA and proxying `/api/` with `client_max_body_size 25m` and `180s` read timeout

### Managed Cloud / Serverless Caveats

If deploying the frontend on **Vercel** and backend separately (e.g., Render, Railway, Fly.io, or Cloud Run):
- Set `VITE_API_URL` in the frontend build environment to your HTTPS backend origin.
- Configure **managed PostgreSQL** (e.g., Supabase / Neon / RDS) via `DATABASE_URL`.
- Configure a **persistent ChromaDB server** via `CHROMA_HOST` + `CHROMA_PORT` (or attach a persistent disk volume for `CHROMA_PERSIST_DIR` and `UPLOAD_DIR`).

---

## Testing Guide

### Backend Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

Or run verbose output explicitly on the test directory:

```bash
python -m pytest app/tests -v
```

### Frontend Tests, Lint, and Build

```bash
cd frontend
npm test
npm run lint
npm run build
```

> **Note on Live Gemini & Tesseract Verification:** Automated tests mock external Gemini HTTP/SDK calls and Tesseract OCR outputs when credentials or host binaries are absent. Before releasing to production with live keys, verify `/api/v1/health` reports `"status": "healthy"` and `"ocr": {"available": true}`.

---

## Summary of Engineering Repairs

1. **Phase 1 (Backend Stabilization & Security):** Removed forced `"Ready"` status override on failed uploads; removed cross-tenant `user_id == 1` leaks and auth auto-provisioning/password-reset bypasses; fixed `/api/v1/health` shadowing and missing config attributes; enabled SQLite `PRAGMA foreign_keys=ON`; added transactional vector/SQL rollback and `POST /api/v1/documents/{doc_id}/retry`.
2. **Phase 2 (PDF Extraction & OCR):** Added dual-engine PDF extraction (`PyMuPDF` + pure-Python `pypdf` fallback), Tesseract binary detection (`OCREngine`), scanned & mixed PDF OCR with image SHA-256 deduplication, page-number preservation, and configurable file-size/page-count limits.
3. **Phase 3 (Hierarchical Summarization):** Built `SummarizationService` with full-document chunk batching, map-reduce + intermediate tree-reduce, strict chunk/page citation validation, quality checks, and honest provider error reporting via `POST /api/v1/documents/{doc_id}/summarize` and `POST /api/v1/documents/summarize`.
4. **Phase 4 (RAG, Embeddings & Vector DB):** Added embedding dimension validation and 429/5xx retries; enriched ChromaDB metadata; removed fake `0.90`/`1.0` scores and threshold bypasses; implemented balanced multi-doc retrieval, explicit `RERANKING_ENABLED` Gemini reranking, verified vector deletion, orphan reconciliation (`POST /api/v1/documents/reconcile-vectors`), and `POST /api/v1/documents/search`.
5. **Phase 5 (Frontend Integration):** Connected upload progress/retry, structured summary studio & document summary view, direct semantic search, error/retry chat states, `.md`/`.json` exports, and live system health telemetry; removed fake Google login and hardcoded placeholder takeaways/scores.
6. **Phase 6 (Production Readiness):** Added PostgreSQL + persistent volumes to `docker-compose.yml`, remote ChromaDB client support, Nginx 25MB upload & 180s timeout config, E2E/concurrency tests, and updated environment/deployment docs.
