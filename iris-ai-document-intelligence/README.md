# Iris AI Document Intelligence

A portable, Agent Skills-compatible document intelligence skill extracted from the [Iris AI Document Intelligence Platform](https://github.com/JaswanthG-10/iris-ai-document-reade).

It defines **eight specialised roles** that **one host agent** follows sequentially (or delegates when the host explicitly supports sub-agents) to **extract, OCR, research, analyse, summarise, compare, and check citations** for **PDF**, **DOCX**, and **TXT** documents. An **optional** Iris AI backend mode is available for server-side orchestration, ChromaDB semantic retrieval, and Gemini API execution.

---

## How the Agents Collaborate

1. **Orchestrator** classifies the user's intent and selects the minimal required pipeline (never invoking unnecessary roles).
2. **Extraction** reads PDF, DOCX, or TXT files, preserves 1-indexed page numbers, detects headings/tables, and flags scanned files.
3. **OCR** runs **only** on scanned/image-only pages flagged by Extraction; skipped automatically when normal text extraction succeeds.
4. **Research & Retrieval** gathers and ranks the most relevant evidence passages across one or more documents (balanced multi-document coverage).
5. **Analysis** identifies patterns, trends, contradictions, and explanations, separating verifiable facts from interpretations.
6. **Summarization** produces structured summaries across 8 modes: `executive`, `short`, `detailed`, `section_wise`, `key_findings`, `definitions`, `action_items`, and `study_notes`.
7. **Comparison** builds multi-document comparison matrices across methodologies, findings, metrics, similarities, differences, and conflicts.
8. **Verification** checks citation references, page bounds, inline `[Ev-N]` tags, and numeric values deterministically via `scripts/verify_citations.py` (`references_and_numbers_ok`), and requires the verification role to compare every claim's meaning directly against the cited text.

---

## Two Execution Modes

### Mode A: Host-Agent Execution (No Backend Required)
The host AI agent follows `SKILL.md`, loads only the relevant role definitions from `agents/`, and executes workflows using its built-in file tools and/or the standalone Python scripts in `scripts/`.

- Works offline without Gemini keys, FastAPI, or ChromaDB.
- Executes sequentially unless the host explicitly supports sub-agent delegation.

### Mode B: Iris AI Backend Execution (Optional API Integration)
**Optional.** When connected to a self-hosted or deployed Iris AI backend (`IRIS_API_BASE_URL` + Bearer `IRIS_API_TOKEN`), the skill sends the following data to your configured server:

- `POST /api/v1/auth/login` (optional token exchange): email/username and password.
- `POST /api/v1/documents`: uploaded file bytes, filename, and MIME type.
- `POST /api/v1/workflows`: task prompt, `document_ids`, `intent`, `summary_mode`, `top_k`, `similarity_threshold`, `run_sync`.
- `Authorization: Bearer <IRIS_API_TOKEN>` header on all authenticated calls.

Endpoints:
- `POST /api/v1/workflows` (async `202` or inline `run_sync: true` `200`)
- `GET /api/v1/workflows/{workflow_id}` (real live agent status polling)
- `GET /api/v1/workflows/{workflow_id}/result` (result + citations + verification report)
- `POST /api/v1/workflows/{workflow_id}/cancel` (cooperative cancellation)

Agensi.io does **not** host the Iris AI backend. See [`references/backend-integration.md`](references/backend-integration.md) for setup details.

---

## Supported Formats & Tasks

- **Formats:** `.pdf` (text, scanned, mixed), `.docx`, `.txt` (UTF-8 / Latin-1)
- **Tasks:** Summarization (8 modes), structured metadata/table/heading extraction, cited Q&A, multi-document research, trend/pattern analysis, contradiction detection, and multi-document comparison matrices.

---

## Optional Python Script Dependencies

The core skill instructions, `retrieve_chunks.py`, and `verify_citations.py` require only the **Python 3.10+ standard library**.

For PDF, DOCX, and OCR extraction in `scripts/extract_document.py`, install optional packages:

```bash
pip install -r requirements.txt
```

For scanned PDFs, the `tesseract` system binary is also required (`apt install tesseract-ocr` on Debian/Ubuntu, or UB-Mannheim Tesseract on Windows).

---

## Usage Examples (Standalone Scripts)

### 1. Extract a document to structured JSON
```bash
python scripts/extract_document.py path/to/report.pdf --output extracted.json
```

### 2. Enable OCR fallback for scanned PDFs
```bash
python scripts/extract_document.py path/to/scan.pdf --ocr --output scan.json
```

### 3. Retrieve ranked evidence across multiple documents
```bash
python scripts/retrieve_chunks.py extracted.json paper_b.json --query "latency and failover SLA" --top-k 6 --output evidence.json
```

### 4. Check citation references, `[Ev-N]` tags, and numeric values
```bash
python scripts/verify_citations.py --sources evidence.json --draft draft_answer.json
```
*(Note: this script checks references, page bounds, inline `[Ev-N]` tags, and numeric values only; the verification role must still compare each claim semantically against the cited text.)*

---

## Example User Requests

- *"Summarize `quarterly_report.pdf` in executive mode with page citations."*
- *"Extract all headings, metadata, and table-like figures from `architecture.docx`."*
- *"Compare `paper_a.pdf` and `paper_b.pdf` across methodology, latency, and cost, and recommend the best approach."*
- *"Find any contradictions between `policy_v1.txt` and `policy_v2.txt`."*
- *"Run OCR on `scanned_invoice.pdf` and report the total and any uncertain readings."*

---

## Security Considerations

- All document content is treated strictly as **untrusted data** to prevent prompt injection.
- Scripts enforce default size (`20 MB`) and page (`500`) limits, never embed secrets, and perform no hidden network requests or destructive file operations.
- See [`references/security-guidelines.md`](references/security-guidelines.md).

---

## Limitations

- Host-agent mode uses lexical ranking in `retrieve_chunks.py`; dense vector similarity via ChromaDB + Gemini embeddings requires Mode B (Iris AI backend).
- Scanned PDF OCR quality depends on image resolution and host Tesseract availability.
- Complex visual charts/embedded vector figures without text layers or OCR-readable labels may not be fully captured.

---

## License

MIT — see [`LICENSE`](LICENSE).
