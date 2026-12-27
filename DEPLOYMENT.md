# Iris AI — Production Deployment Architecture

## Why Vercel Cannot Host the Backend

Vercel Python Serverless Functions enforce a **500 MB** maximum unpacked bundle size. Deploying `backend/` to Vercel fails with:

`[LAMBDA_SIZE_EXCEEDED] Total bundle size (564.32 MB) exceeds maximum function size (500 MB).`

Top installed dependencies measured in `backend/requirements.txt` (including transitive deps):

| Package | Size | Role |
|---|---|---|
| `scipy` | 129.13 MB | Transitive dependency |
| `kubernetes` | 74.75 MB | Transitive dependency of `chromadb` |
| `chromadb` | 67.42 MB | Vector storage & semantic retrieval |
| `pymupdf` | 53.14 MB | Primary PDF & image extraction |
| `numpy` | 51.57 MB | Transitive dependency of `chromadb`/`onnxruntime` |
| `onnxruntime` | 42.99 MB | Transitive dependency of `chromadb` |
| `sqlalchemy` | 18.07 MB | ORM / PostgreSQL / SQLite |
| `pillow` | 15.61 MB | Image decoding for OCR |
| `grpcio` | 12.71 MB | Transitive dependency of `chromadb` |
| `cryptography` | 10.71 MB | JWT signing |
| `google-genai` | 10.17 MB | Gemini embeddings SDK |

In addition, scanned PDF OCR requires the **system `tesseract-ocr` binary**, and stateful uploads/ChromaDB cannot rely on ephemeral serverless `/tmp` storage.

---

## Recommended Production Architecture

- **Vercel:** React + Vite **frontend only** (`frontend/` root directory).
- **Render or Railway:** Containerized **FastAPI API server** (`backend/Dockerfile`) + **Celery worker**.
- **PostgreSQL 16:** Persistent relational database (users, documents, chunks, chat history, multi-agent workflows).
- **Redis:** Durable Celery broker & result backend for multi-agent workflow tasks.
- **Persistent Vector Storage:** Remote ChromaDB server (`CHROMA_HOST` / `CHROMA_PORT` / `CHROMA_SSL`) **or** a persistent volume mounted at `CHROMA_PERSIST_DIR`.

> **Important:** When running **separate** API and worker containers (as in Render/Railway), configure a **remote ChromaDB server** (`CHROMA_HOST` + `CHROMA_PORT`) and shared object storage (or a shared persistent disk where supported) so both API and worker access the same documents and vectors.

---

## Option 1: Deploy Backend on Render (`render.yaml`)

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint** and select this repository (`render.yaml`).
3. Supply the prompted secret environment variables:
   - `GEMINI_API_KEY`: your Google Gemini API key.
   - `CORS_ORIGINS`: exact comma-separated Vercel frontend URL(s), e.g. `https://your-iris-app.vercel.app`.
4. Render provisions `iris-ai-db` (PostgreSQL 16), `iris-ai-redis` (Redis), `iris-ai-api` (FastAPI web service), and `iris-ai-worker` (Celery worker).
5. Verify health: `GET https://<your-render-api>/api/v1/health` reports `"database": "connected"`, `"worker": {"mode": "celery", "status": "connected"}`, and `"ocr": {"available": true}`.

---

## Option 2: Deploy Backend on Railway (`backend/railway.json`, `backend/Procfile`)

1. Create a Railway project with **PostgreSQL** and **Redis** services.
2. Add an **API** service pointing to root directory `backend/` (uses `backend/Dockerfile` and `backend/railway.json`).
   - Start command: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`
   - Health check path: `/api/v1/health`
3. Add a **Worker** service pointing to root directory `backend/` with the same environment variables.
   - Start command: `celery -A app.workers.celery_app worker --loglevel=info --concurrency=2`
4. Set required environment variables on both services:
   - `ENVIRONMENT=production`
   - `SECRET_KEY=<strong-random-32+-byte-hex>`
   - `GEMINI_API_KEY=<your-gemini-api-key>`
   - `DATABASE_URL=<railway-postgres-url>`
   - `REDIS_URL=<railway-redis-url>`
   - `WORKFLOW_EXECUTOR=celery`
   - `CORS_ORIGINS=https://your-iris-app.vercel.app`
   - `UPLOAD_DIR=/app/data/uploads` (mount persistent volume)
   - `CHROMA_HOST` / `CHROMA_PORT` (recommended for shared API + worker vector DB) or `CHROMA_PERSIST_DIR=/app/data/chroma_db`

---

## Deploy Frontend on Vercel (Frontend Only)

1. In Vercel, set **Root Directory** to `frontend`.
2. **Do not** deploy `backend/` as a Vercel Function.
3. Add Environment Variable:
   - `VITE_API_URL=https://<your-render-or-railway-api-domain>` (no trailing `/api/v1` required; the client appends it automatically).
4. Redeploy the frontend.
5. Confirm in Chrome DevTools that requests go to `https://<your-api-domain>/api/v1/workflows`.

---

## Database Schema & Migrations

On startup, `Base.metadata.create_all(bind=engine)` creates all required tables (`users`, `documents`, `document_chunks`, `processing_jobs`, `conversations`, `messages`, `message_sources`, `agent_workflows`) idempotently.

For controlled schema changes on an existing production PostgreSQL database:
1. Back up the database first (`pg_dump "$DATABASE_URL" > backup.sql`).
2. Verify connectivity and inspect tables with `psql "$DATABASE_URL" -c "\dt"`.
3. For future non-additive migrations, introduce Alembic (`alembic init alembic`), point `target_metadata` to `app.models.base.Base.metadata`, and run `alembic upgrade head` in a pre-deploy command before swapping containers.
