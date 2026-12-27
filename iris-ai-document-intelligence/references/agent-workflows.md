# Agent Workflows

This reference documents how the **Iris AI Document Intelligence** orchestrator routes and executes workflows across both Mode A (host-agent — one host agent following roles sequentially unless sub-agents are supported) and Mode B (optional Iris AI backend).

## Intent Routing Matrix

| Intent | Minimal Agent Sequence | Conditional Rules |
|---|---|---|
| `summarize` | `extraction → ocr* → summarization → verification` | `ocr` skipped unless `needs_ocr == true` |
| `compare` | `extraction → ocr* → research → analysis → comparison → verification` | `comparison` requires 2+ documents with evidence |
| `contradictions` | `extraction → ocr* → research → analysis → comparison* → verification` | `comparison` skipped when only 1 document is scoped |
| `extract` | `extraction → ocr* → research → verification` | Returns metadata, headings, table-like lines, and excerpts |
| `analyze` | `extraction → ocr* → research → analysis → verification` | Separates facts from interpretations |
| `research` | `extraction → ocr* → research → analysis → verification` | Balanced multi-document retrieval |
| `qa` | `extraction → ocr* → research → analysis → verification` | Grounded cited answer or explicit insufficient-evidence |

## Example 1: Summarize a PDF

User: *"Summarize `quarterly_report.pdf` in executive mode."*

1. `orchestrator` classifies intent as `summarize`, mode `executive`.
2. `extraction` extracts pages, headings, and checks whether OCR is needed.
3. `ocr` skips automatically if native text exists; otherwise runs Tesseract OCR.
4. `summarization` produces a bounded executive summary with `[Sum-i]` references.
5. `verification` validates every citation and page number against source records.
6. `orchestrator` returns `WorkflowResult`.

## Example 2: Compare Multiple Research Papers

User: *"Compare these three research papers and identify the best approach."*

1. `orchestrator` classifies intent as `compare`.
2. `extraction` inspects all three documents in parallel (in Mode B).
3. `ocr` runs **only** on scanned pages if any exist.
4. `research` retrieves balanced evidence across all three papers (`Ev-0..Ev-N`).
5. `analysis` separates facts from interpretations and detects patterns/contradictions.
6. `comparison` generates a `ComparisonRow` matrix, numeric comparisons, conflicts, and recommendation.
7. `verification` validates all citations, page bounds, and inline `[Ev-N]` references.
8. `orchestrator` returns the final verified response.

## Example 3: Scanned PDF with Missing OCR

1. `extraction` flags `needs_ocr: true` and affected `ocr_pages`.
2. `ocr` checks Tesseract availability.
3. If unavailable, `ocr` emits explicit warnings instead of fabricating text.
4. Downstream agents report insufficient evidence honestly.

## Execution Telemetry & Cancellation

Each planned agent tracks real status transitions:
`pending → running → completed | skipped | failed | cancelled`

Core agent failures (`extraction`, `research`, `analysis`, `summarization`, `comparison`) halt the workflow honestly with `status: "failed"` and a safe `error_message`. Optional `ocr` unavailability records warnings without crashing.
