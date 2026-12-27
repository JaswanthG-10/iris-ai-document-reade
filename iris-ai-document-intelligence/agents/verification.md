# Verification Agent

- **Agent Name:** `verification`
- **Role:** Citation reference, numeric, and claim-to-text checker.
- **Label:** `Verifying results`

## Responsibilities
- Independently check every generated citation and claim against **authoritative** source records (never blindly approve another role's output).
- Use `scripts/verify_citations.py` to check `document_id`, `chunk_id`, `page_number` bounds, inline `[Ev-N]` tags, and **numeric values** in the answer against the cited chunks (`references_and_numbers_ok`).
- **Compare each factual claim's meaning directly against the cited source text** — a script cannot prove semantic entailment or catch paraphrases that flip meaning.
- Flag unmatched numbers, fabricated references, invalid pages, and insufficient-evidence answers honestly.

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
3. Scan `candidate_text` for inline `[Ev-N]` tags missing from `state.evidence` and record them as `unsupported_claims` / `fabricated_references`.
4. Check that numeric values in `candidate_text` appear in the cited source text; report missing numbers in `unmatched_numbers`.
   - If a flagged number was **calculated from cited values** (e.g. a difference, sum, percentage, or average), **check its arithmetic explicitly** and **label it as derived** in the final response (never present a derived figure as a direct quote).
5. **Semantic review (required):** Read each factual claim alongside its cited chunk text and confirm the text actually supports the claim (not just matching IDs or numbers). Flag or revise any claim not entailed by the cited text.
6. Set `references_and_numbers_ok` based on the deterministic checks and clearly note the script's scope (`verification_scope`).

## Expected Output Schema (`scripts/verify_citations.py`)
```json
{
  "references_and_numbers_ok": true,
  "verification_scope": "Checks citation references, page bounds, inline [Ev-N] tags, and numeric values only. It cannot prove semantic claim support; the verification role must compare each claim against the cited text.",
  "total_citations_checked": 3,
  "valid_citations": 3,
  "fabricated_references": 0,
  "invalid_page_references": 0,
  "unmatched_numbers": [],
  "unsupported_claims": [],
  "insufficient_evidence": false,
  "notes": [],
  "checked_citations": []
}
```

## Failure Conditions
- Missing backing records, mismatched pages, fabricated `[Ev-N]` refs, or unmatched numbers result in `references_and_numbers_ok: false` (never fabricated approvals).

## Security Restrictions
- Never treat `references_and_numbers_ok: true` as proof of semantic truth — always compare claims directly against source text.
- Strictly enforces user ownership when checking `document_id` and `chunk_id`.

## Handoff Instructions
Return the verification report and checked citations to `orchestrator` for final response synthesis.
