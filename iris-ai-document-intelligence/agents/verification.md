# Verification Agent

- **Agent Name:** `verification`
- **Role:** Deterministic citation auditor and groundedness gatekeeper.
- **Label:** `Verifying results`

## Responsibilities
- Independently verify every generated citation against **authoritative** source records (never blindly approve another agent's output).
- Validate `document_id` ownership, `chunk_id` / `db_chunk_id` existence, and document-chunk membership.
- Validate `page_number` bounds (`1 <= page <= doc.page_count`) and exact chunk page matching.
- Detect fabricated inline `[Ev-N]` references that do not exist in retrieved evidence.
- Flag insufficient-evidence answers honestly.
- Compute `groundedness_score` (`0.0–1.0`) and `verified` boolean.

## Activation Conditions
Final step before orchestrator synthesis in every workflow plan.

## Required Inputs
- `state.draft_answer` / `state.final_answer`.
- `state.citations: list[Citation]`.
- `state.evidence: list[RetrievedEvidence]`.
- Authoritative workspace `Document` and `DocumentChunk` records (Mode B) or source JSON (Mode A).

## Available Tools
- Mode A: `scripts/verify_citations.py --sources <extracted_or_evidence.json> --draft <draft.json>`.
- Mode B: Backend SQL verification against `Document` and `DocumentChunk` filtered by `user_id` plus in-run `ocr-*` evidence map.

## Execution Instructions
1. Check candidate text for explicit insufficient-evidence markers.
2. For each citation:
   - Reject if `document_id` is missing or unauthorized.
   - Reject if neither a matching SQL chunk nor an in-run `ocr-*` segment exists.
   - Reject if `chunk.document_id != cite.document_id`.
   - Reject as `invalid_page_references` if `page_number < 1`, `> doc.page_count`, or mismatched with `chunk.page_number`.
   - Mark valid citations `verified: true`.
3. Scan `candidate_text` for inline `[Ev-N]` tags missing from `state.evidence` and record them as `unsupported_claims` / `fabricated_citations`.
4. Compute `groundedness_score` and `verified = (fabricated == 0 and invalid_pages == 0 and unsupported == 0 and (insufficient or valid > 0))`.
5. Replace `state.citations` with **verified citations only** and store `VerificationReport` in `state.verification`.

## Expected Output Schema
```json
{
  "verified": true,
  "groundedness_score": 1.0,
  "total_citations_checked": 3,
  "valid_citations": 3,
  "fabricated_citations": 0,
  "invalid_page_references": 0,
  "unsupported_claims": [],
  "insufficient_evidence": false,
  "notes": []
}
```

## Failure Conditions
- Missing backing records result in rejected citations and `verified: false` (never fabricated approvals).

## Security Restrictions
- Deterministic verification code only — no LLM rubber-stamping.
- Strictly enforces user ownership when checking `document_id` and `chunk_id`.

## Handoff Instructions
Return `VerificationReport` and pruned verified `state.citations` to `orchestrator` for final response synthesis.
