# Iris AI Backend Integration (Mode B)

Agensi.io does **not** host the Iris AI backend. When you want dense ChromaDB semantic retrieval, persistent SQLAlchemy workflow tracking, or server-side Gemini multi-agent execution, connect to a self-hosted or deployed **Iris AI** backend.

## Data Sent to `IRIS_API_BASE_URL`

Backend mode is **optional**. When enabled, only the following data is transmitted to your configured server:
- `POST /api/v1/auth/login` (only when obtaining a token): email/username and password.
- `POST /api/v1/documents`: uploaded document bytes, filename, and MIME type.
- `POST /api/v1/workflows`: task prompt text, `document_ids`, `intent`, `summary_mode`, `top_k`, `similarity_threshold`, `run_sync`.
- `Authorization: Bearer <IRIS_API_TOKEN>` header on every authenticated request.

No data is sent anywhere in Mode A (host-agent mode), and the bundled Python scripts make zero network calls.

## Configuration Environment Variables

| Variable | Description | Example |
|---|---|---|
| `IRIS_API_BASE_URL` | Base URL of your deployed Iris AI FastAPI server | `https://your-iris-backend.example.com` |
| `IRIS_API_TOKEN` | Bearer JWT token obtained from `/api/v1/auth/login` | `<runtime-secret-token>` |

Never hardcode URLs, tokens, or `GEMINI_API_KEY` values inside skill files or prompts.

## Authentication Flow

1. Obtain a JWT access token via `POST {IRIS_API_BASE_URL}/api/v1/auth/login` with JSON `{"username": "<email>", "password": "<password>"}` or OAuth2 form data.
2. Include `Authorization: Bearer ${IRIS_API_TOKEN}` on every document and workflow request.

## Multi-Agent Workflow Endpoints

### Start a workflow
`POST /api/v1/workflows`

```json
{
  "task": "Compare these two papers on latency and methodology.",
  "document_ids": [1, 2],
  "intent": null,
  "summary_mode": "executive",
  "top_k": 8,
  "similarity_threshold": 0.12,
  "run_sync": false
}
```
- Returns `202 Accepted` with `WorkflowSummary` when `run_sync: false`.
- Returns `200 OK` with full `WorkflowResult` when `run_sync: true`.

### List workflows
`GET /api/v1/workflows?limit=30`

### Poll workflow status
`GET /api/v1/workflows/{workflow_id}`

Returns real per-agent statuses (`pending`, `running`, `completed`, `skipped`, `failed`, `cancelled`).

### Retrieve final verified result
`GET /api/v1/workflows/{workflow_id}/result`

Returns `final_answer`, verified `citations`, `verification`, optional `summary`, `analysis`, `comparison`, `comparison_table`, and `warnings`.

### Cancel an active workflow
`POST /api/v1/workflows/{workflow_id}/cancel`

## Existing Document & Health Endpoints

- `POST /api/v1/documents` — upload PDF, DOCX, or TXT (20 MB bounded streaming; returns `413` if oversized).
- `GET /api/v1/documents` — list owned documents.
- `GET /api/v1/health` — verify database, ChromaDB, embedding/generation provider config, and Tesseract OCR status.

## Error Handling

- `401 Unauthorized` — missing/expired Bearer token; prompt user to re-authenticate.
- `404 Not Found` — document or workflow does not exist or belongs to another user.
- `413 Payload Too Large` — uploaded document exceeds server `MAX_FILE_SIZE_MB` (default `20 MB`).
- `422 Unprocessable Entity` — invalid request parameters (sanitized error details, no raw input echo).
- `502 / 503 / 504` — upstream AI provider unavailable or timed out; report honestly instead of fabricating results.
