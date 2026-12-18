# Iris AI — Engineering Repair Progress

## Phase 1 — Backend Stabilization and Security
- [x] Fix document processing status tracking (`Upload`, `Extraction`, `Chunking`, `Embedding`, `Indexing`, `Completion`) and preserve `Failed` status + error message (removed forced `"Ready"` override)
- [x] Fix multi-user data isolation in `DocumentRepository`, `RetrievalService`, `api/documents.py`, and `api/chat.py` (removed `user_id == 1` leak, enforced ownership on `selected_document_ids` and conversations)
- [x] Remove insecure auth auto-provisioning and demo password-overwrite bypass in `api/auth.py`
- [x] Fix `/api/v1/health` shadowing in `main.py`, add missing config attributes, and report real DB, disk, ChromaDB, embedding/LLM provider, and OCR status
- [x] Fix DB transaction boundaries, SQLite `PRAGMA foreign_keys=ON`, unique `(user_id, content_hash)` constraint, and vector/SQL rollback on failures
- [x] Add request ID validation (`Path(..., ge=1)`) and retry endpoint `POST /api/v1/documents/{doc_id}/retry`
- [x] Verified with 30 passing backend tests (`test_auth.py`, `test_document.py`, `test_rag.py`, `test_phase1_security.py`)

## Phase 2 — PDF Extraction and OCR Repair
- [x] Configure PDF & OCR dependencies (`pypdf`, `pytesseract`, `pillow`, `pymupdf` optional native acceleration, Tesseract binary detection & Dockerfile updates)
- [x] Support text-based PDFs, scanned PDFs, image-only PDF pages, and mixed text+image PDFs
- [x] Implement accurate OCR availability detection (`OCREngine.get_status()`) and clear error reporting when OCR is required but unavailable
- [x] Preserve 1-indexed page numbers and per-page extraction source metadata
- [x] Handle empty, corrupted, password-protected, oversized, and textless PDFs cleanly
- [x] Prevent duplicate extraction and unnecessary OCR processing (image SHA-256 caching, small-icon filtering, `/retry` no-op when `Ready` unless `force=true`)
- [x] Enforce configurable file-size and page-count limits
- [x] Added Phase 2 tests in `test_phase2_pdf_ocr.py` (36/36 tests passing)

## Phase 3 — Rebuild PDF Summarization
- [x] Implemented `SummarizationService` with hierarchical Map-Reduce pipeline across ALL document chunks (never capped at top 5)
- [x] Added `POST /api/v1/documents/{doc_id}/summarize` and `POST /api/v1/documents/summarize` with structured `DocumentSummaryResponse`
- [x] Preserved chunk IDs and page references across batches and intermediate tree-reduce passes
- [x] Enforced strict citation validation (rejecting fabricated chunk IDs / invalid pages) and quality checks (empty/repetitive/missing sections)
- [x] Returned explicit `ProviderException` errors on missing keys, timeouts, or HTTP failures (no fake fallback summaries)
- [x] Added Phase 3 tests in `test_phase3_summarization.py` (41/41 tests passing)

## Phase 4 — RAG, Embeddings, and Vector Database Repair
- [x] Validated embedding model, dimensions (`EMBEDDING_DIMENSIONALITY`), empty-chunk rejection, and bounded 429/5xx retries in `EmbeddingService`
- [x] Stored `user_id`, `document_id`, `page_number`, `chunk_id`, `chunk_index`, and `embedding_model` metadata in ChromaDB with duplicate-ID protection
- [x] Enforced strict `user_id` ownership in all retrieval paths, removed artificial `0.90`/`1.0` scores and threshold bypasses, and added balanced multi-document retrieval
- [x] Replaced stub reranker (`[0.0] * n`) with explicit `RERANKING_ENABLED` check and real Gemini passage reranking when enabled
- [x] Implemented verified vector deletion and `VectorService.reconcile_orphans` + `POST /api/v1/documents/reconcile-vectors`
- [x] Separated `embedding` vs `generation` `ProviderException`s and removed fake fallback synthesis in `AnswerService`
- [x] Added `POST /api/v1/documents/search` and Phase 4 tests in `test_phase4_rag.py` (46/46 tests passing)

## Phase 5 — Frontend and Backend Integration
- [x] Connected `UploadModal`, `DocumentLibraryPage`, and `DocumentDetailsPage` to real backend statuses (`Ready` / `Failed`), error messages, and `POST /api/v1/documents/{id}/retry`
- [x] Connected `CollectionsPage` Summarization Studio and `DocumentDetailsPage` to `POST /api/v1/documents/summarize` and `POST /api/v1/documents/{id}/summarize`
- [x] Upgraded `RAGSummaryReport` to render executive summaries, findings, topics, dates, entities, conclusions, validated citations, and `.md`/`.json` exports
- [x] Connected `SearchPage` directly to `POST /api/v1/documents/search` with real cosine similarity scores
- [x] Fixed `ChatPage` to remove hardcoded placeholder takeaways/scores, added error+retry UI and `.md` export
- [x] Removed hardcoded login fallback credentials and fake Google OAuth bypass in `LoginPage`
- [x] Added real `/api/v1/health` telemetry and vector reconciliation controls in `SettingsPage`
- [x] Verified `npm test` (1/1), `npm run lint` (0 errors), and `npm run build` (clean production bundle)

## Phase 6 — Production Readiness and End-to-End Testing
- [x] Added PostgreSQL 16 + persistent volumes (`postgres_data`, `backend_uploads`, `backend_chroma`) to `docker-compose.yml`
- [x] Added `CHROMA_HOST`/`CHROMA_PORT`/`CHROMA_SSL` remote ChromaDB client support and startup warnings for `/tmp` ephemeral storage or default `SECRET_KEY`
- [x] Updated `frontend/nginx.conf` with `client_max_body_size 25m` and `180s` proxy timeouts
- [x] Added E2E multi-doc, unauthorized-access, and concurrent upload tests in `test_phase6_e2e.py`
- [x] Updated `README.md`, `.env.example`, `backend/.env.example`, and `frontend/.env.example`
- [x] Verified full backend test suite (49/49 passing), Ruff lint (`F,E9` 0 errors), frontend test (1/1 passing), frontend lint (0 errors), and production Vite build
