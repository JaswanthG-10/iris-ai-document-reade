# Output Formats & Shared Schemas

All workflows and standalone scripts emit structured JSON compatible with the Iris AI backend Pydantic schemas (`agent_schemas.py` and `workflow_schemas.py`).

## DocumentContext (from `extraction` / `scripts/extract_document.py`)

```json
{
  "document_id": 1,
  "display_name": "report.pdf",
  "file_type": "pdf",
  "size_bytes": 48210,
  "page_count": 4,
  "status": "extracted",
  "needs_ocr": false,
  "ocr_pages": [],
  "ocr_warnings": [],
  "extraction_source": "text",
  "headings": ["Executive Overview", "Methodology"],
  "table_count_estimate": 6,
  "total_chars": 8120,
  "pages": [
    {
      "page_number": 1,
      "text": "...",
      "section_title": null,
      "extraction_source": "text",
      "headings": ["Executive Overview"],
      "table_like_lines": 0
    }
  ]
}
```

## RetrievedEvidence (from `research` / `scripts/retrieve_chunks.py`)

```json
{
  "evidence_id": "Ev-0",
  "document_id": 1,
  "document_name": "report.pdf",
  "chunk_id": "report-p1-c0",
  "page_number": 1,
  "relevance_score": 0.7421,
  "content": "Exact excerpt text from the document..."
}
```

## Citation

```json
{
  "document_id": 1,
  "document_name": "report.pdf",
  "chunk_id": "report-p1-c0",
  "db_chunk_id": null,
  "page_number": 1,
  "relevance_score": 0.7421,
  "supporting_excerpt": "Short verified excerpt...",
  "verified": true
}
```

## Verification Check Output (from `scripts/verify_citations.py`)

```json
{
  "references_and_numbers_ok": true,
  "verification_scope": "Checks citation references, page bounds, inline [Ev-N] tags, and numeric values only. It cannot prove semantic claim support; the verification role must compare each claim against the cited text.",
  "total_citations_checked": 2,
  "valid_citations": 2,
  "fabricated_references": 0,
  "invalid_page_references": 0,
  "unmatched_numbers": [],
  "unsupported_claims": [],
  "insufficient_evidence": false,
  "notes": [],
  "checked_citations": []
}
```
*(Note: the Mode B Iris AI backend API returns `VerificationReport` with `verified` and `groundedness_score` fields from SQL/chunk verification.)*

## ComparisonRow (from `comparison`)

```json
{
  "dimension": "Methodology",
  "values": {
    "paper_a.pdf": "Distributed caching",
    "paper_b.pdf": "Batch processing"
  },
  "assessment": "Paper A minimizes interactive latency.",
  "citations": []
}
```
