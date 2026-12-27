from __future__ import annotations

import re
from typing import Dict, List

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.models.document import Document, DocumentChunk
from app.schemas.agent_schemas import AgentResponse, Citation, VerificationReport
from app.schemas.workflow_schemas import WorkflowState

INSUFFICIENT_MARKERS = (
    "couldn't find enough evidence",
    "could not find enough evidence",
    "insufficient evidence",
    "no extractable content",
)


class VerificationAgent(BaseAgent):
    """Deterministically validates citations, page references, and claim grounding against workspace records."""

    name = "verification"
    label = "Verifying results"
    default_timeout_seconds = 30.0
    max_retries = 0

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        candidate_text = (state.draft_answer or state.final_answer or "").strip()
        lower_text = candidate_text.lower()
        insufficient = any(marker in lower_text for marker in INSUFFICIENT_MARKERS)

        # Load authoritative workspace documents and chunks owned by this user
        owned_docs = (
            db.query(Document)
            .filter(Document.user_id == state.user_id)
            .all()
        )
        docs_by_id: Dict[int, Document] = {d.id: d for d in owned_docs}

        doc_ids_to_check = list(docs_by_id.keys())
        chunks_by_vector: Dict[str, DocumentChunk] = {}
        chunks_by_id: Dict[int, DocumentChunk] = {}
        if doc_ids_to_check:
            db_chunks = (
                db.query(DocumentChunk)
                .filter(
                    DocumentChunk.user_id == state.user_id,
                    DocumentChunk.document_id.in_(doc_ids_to_check),
                )
                .all()
            )
            for ch in db_chunks:
                chunks_by_vector[ch.vector_id] = ch
                chunks_by_id[ch.id] = ch

        # Build OCR evidence lookup for scanned docs processed in-memory this run
        ocr_ev_ids = {
            (ev.document_id, ev.chunk_id): ev
            for ev in state.evidence
            if str(ev.chunk_id).startswith("ocr-")
        }

        verified_citations: List[Citation] = []
        valid_count = 0
        fabricated_count = 0
        invalid_page_count = 0
        notes: List[str] = []
        unsupported_claims: List[str] = []

        for cite in state.citations:
            doc = docs_by_id.get(cite.document_id)
            if doc is None:
                fabricated_count += 1
                notes.append(f"Rejected citation referencing unknown/unauthorized document_id={cite.document_id}.")
                continue

            # Resolve backing chunk (SQL chunk ID, vector ID, or in-run OCR segment)
            matched_chunk: DocumentChunk | None = None
            if cite.db_chunk_id is not None:
                matched_chunk = chunks_by_id.get(cite.db_chunk_id)
            if matched_chunk is None and cite.chunk_id:
                matched_chunk = chunks_by_vector.get(cite.chunk_id)

            is_ocr_ref = (cite.document_id, cite.chunk_id) in ocr_ev_ids

            if matched_chunk is None and not is_ocr_ref:
                fabricated_count += 1
                notes.append(
                    f"Rejected fabricated/missing chunk citation '{cite.chunk_id}' on {doc.display_name}."
                )
                continue

            if matched_chunk is not None and matched_chunk.document_id != doc.id:
                fabricated_count += 1
                notes.append(
                    f"Rejected mismatched chunk citation (chunk {matched_chunk.id} does not belong to doc {doc.id})."
                )
                continue

            # Validate page number
            if cite.page_number is not None:
                max_page = doc.page_count if (doc.page_count and doc.page_count > 0) else None
                if cite.page_number < 1 or (max_page is not None and cite.page_number > max_page):
                    invalid_page_count += 1
                    notes.append(
                        f"Invalid page reference p.{cite.page_number} on {doc.display_name} (max={max_page})."
                    )
                    continue
                if matched_chunk is not None and matched_chunk.page_number is not None:
                    if cite.page_number != matched_chunk.page_number:
                        invalid_page_count += 1
                        notes.append(
                            f"Page mismatch p.{cite.page_number} != chunk page p.{matched_chunk.page_number} on {doc.display_name}."
                        )
                        continue

            valid_count += 1
            verified_citations.append(
                cite.model_copy(
                    update={
                        "document_name": doc.display_name,
                        "db_chunk_id": matched_chunk.id if matched_chunk else cite.db_chunk_id,
                        "verified": True,
                    }
                )
            )

        # Detect any inline [Ev-N] references in answer that do not exist in retrieved evidence
        valid_ev_ids = {ev.evidence_id for ev in state.evidence}
        for ref in sorted(set(re.findall(r"\[Ev-(\d+)\]", candidate_text))):
            token = f"Ev-{ref}"
            if token not in valid_ev_ids:
                fabricated_count += 1
                unsupported_claims.append(f"Inline reference [{token}] does not match any retrieved evidence.")

        if not candidate_text and not state.summary and not state.comparison:
            insufficient = True
            notes.append("No substantive answer was produced.")
        elif not insufficient and valid_count == 0 and not state.evidence:
            insufficient = True
            notes.append("Answer lacks verifiable supporting evidence.")

        total_checked = len(state.citations)
        if insufficient:
            groundedness = 1.0 if (fabricated_count == 0 and invalid_page_count == 0) else 0.0
        elif total_checked == 0:
            groundedness = 0.0 if candidate_text else 1.0
        else:
            groundedness = round(valid_count / total_checked, 3)

        verified_flag = (
            fabricated_count == 0
            and invalid_page_count == 0
            and len(unsupported_claims) == 0
            and (insufficient or valid_count > 0)
        )

        report = VerificationReport(
            verified=verified_flag,
            groundedness_score=max(0.0, min(1.0, groundedness)),
            total_citations_checked=total_checked,
            valid_citations=valid_count,
            fabricated_citations=fabricated_count,
            invalid_page_references=invalid_page_count,
            unsupported_claims=unsupported_claims,
            insufficient_evidence=insufficient,
            notes=notes,
        )

        state.citations = verified_citations
        state.verification = report

        summary = (
            f"Verified {valid_count}/{total_checked} citation(s); "
            f"groundedness={report.groundedness_score:.2f}"
            + (" (insufficient evidence flagged)." if insufficient else ".")
        )
        warnings = list(notes) + list(unsupported_claims)

        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=summary,
            data=report.model_dump(),
            citations=verified_citations,
            warnings=warnings,
        )
