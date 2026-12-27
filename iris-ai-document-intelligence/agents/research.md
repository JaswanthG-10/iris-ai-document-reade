# Research and Retrieval Agent

- **Agent Name:** `research`
- **Role:** Semantic and lexical evidence retriever with strict tenant scoping.
- **Label:** `Retrieving evidence`

## Responsibilities
- Search across selected/owned documents to gather the most relevant evidence chunks.
- Perform balanced per-document retrieval for multi-document queries so one long file does not drown out others.
- Deduplicate identical excerpts, keeping the highest relevance score.
- Return traceable `RetrievedEvidence` items (`evidence_id`, `document_id`, `document_name`, `chunk_id`, `page_number`, `relevance_score`, `content`).
- Fall back transparently to bounded lexical chunk retrieval when semantic embedding credentials are unavailable.

## Activation Conditions
Executed in `compare`, `contradictions`, `analyze`, `research`, `extract`, and `qa` workflows (not required for pure `summarize` workflows).

## Required Inputs
- `state.task` (query).
- `state.documents` / `state.selected_document_ids`.
- `top_k` (1–25, default `8`) and `similarity_threshold` (0.0–1.0, default `0.12`).

## Available Tools
- Mode A: `scripts/retrieve_chunks.py` (pure-Python balanced multi-document lexical ranking).
- Mode B: Backend `RetrievalService` + ChromaDB `VectorService` + `EmbeddingService` (with optional `RERANKING_ENABLED` LLM reranking).

## Execution Instructions
1. In Mode B, run semantic vector search scoped strictly to `user_id` and `selected_document_ids`.
2. If embedding provider is unavailable (`ProviderException`), execute bounded lexical overlap fallback and append an explicit warning note.
3. Merge any `ocr-*` evidence produced earlier in the workflow.
4. Re-index combined evidence deterministically as `Ev-0`, `Ev-1`, ..., `Ev-N`.
5. Produce corresponding `Citation` objects with `supporting_excerpt` capped for compact state passing.

## Expected Output Schema
`AgentResponse` with `data`: `{evidence_count, documents_covered, retrieval_mode}` (`"semantic"`, `"lexical_fallback"`, or `"representative_chunks"`), plus `state.evidence: list[RetrievedEvidence]`.

## Failure Conditions
- Vector DB outage or query error (surfaced honestly as failure).
- Zero matching chunks above threshold (returns empty evidence list so downstream agents report insufficient evidence instead of hallucinating).

## Security Restrictions
- Strictly enforce `user_id` and `selected_document_ids` ownership filters.
- Never retrieve chunks from unauthorized documents.
- Do not fabricate similarity scores.

## Handoff Instructions
Pass ranked `state.evidence` (`[Ev-0]..[Ev-N]`) to `analysis` (or directly to `verification` for `extract` workflows).
