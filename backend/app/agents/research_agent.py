from __future__ import annotations

import logging
from typing import Dict, List

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.core.exceptions import ProviderException
from app.models.document import DocumentChunk
from app.schemas.agent_schemas import AgentResponse, Citation, RetrievedEvidence
from app.schemas.workflow_schemas import WorkflowState
from app.services.retrieval_service import RetrievalService

logger = logging.getLogger("documind")


class ResearchAgent(BaseAgent):
    """Searches uploaded documents via ChromaDB vector retrieval with tenant isolation."""

    name = "research"
    label = "Retrieving evidence"
    default_timeout_seconds = 35.0
    max_retries = 1

    def _lexical_fallback(
        self,
        state: WorkflowState,
        db: Session,
        doc_names: Dict[int, str],
    ) -> List[RetrievedEvidence]:
        """Bounded lexical fallback used ONLY when embedding provider is unavailable."""
        query_filter = [DocumentChunk.user_id == state.user_id]
        if state.selected_document_ids:
            query_filter.append(DocumentChunk.document_id.in_(state.selected_document_ids))

        chunks = (
            db.query(DocumentChunk)
            .filter(*query_filter)
            .order_by(DocumentChunk.document_id.asc(), DocumentChunk.chunk_index.asc())
            .limit(80)
            .all()
        )
        scored: List[tuple[float, DocumentChunk]] = []
        for ch in chunks:
            score = RetrievalService._lexical_overlap_score(state.task, ch.content)
            if score > 0:
                scored.append((score, ch))
        scored.sort(key=lambda item: item[0], reverse=True)

        # If broad task words had zero overlap (e.g. "compare these papers"), take representative leading chunks
        if not scored and state.intent in {"compare", "analyze", "summarize", "extract"}:
            seen_docs: dict[int, int] = {}
            for ch in chunks:
                count = seen_docs.get(ch.document_id, 0)
                if count < 3:
                    scored.append((0.35, ch))
                    seen_docs[ch.document_id] = count + 1

        results: List[RetrievedEvidence] = []
        for idx, (score, ch) in enumerate(scored[: state.top_k]):
            results.append(
                RetrievedEvidence(
                    evidence_id=f"Ev-{idx}",
                    document_id=ch.document_id,
                    document_name=doc_names.get(ch.document_id, f"Document #{ch.document_id}"),
                    chunk_id=ch.vector_id,
                    db_chunk_id=ch.id,
                    chunk_index=ch.chunk_index,
                    page_number=ch.page_number,
                    relevance_score=max(0.0, min(1.0, float(score))),
                    content=ch.content,
                )
            )
        return results

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        doc_names = {d.document_id: d.display_name for d in state.documents}
        ready_doc_ids = [d.document_id for d in state.documents if d.status == "Ready"]
        warnings: List[str] = []
        retrieval_mode = "semantic"

        raw_hits = []
        if ready_doc_ids:
            try:
                raw_hits = RetrievalService.retrieve_context(
                    user_id=state.user_id,
                    query=state.task,
                    selected_doc_ids=ready_doc_ids,
                    top_k=state.top_k,
                    similarity_threshold=state.similarity_threshold,
                    db=db,
                )
            except ProviderException as exc:
                retrieval_mode = "lexical_fallback"
                warnings.append(
                    f"Semantic embedding retrieval unavailable ({exc.message}); used lexical chunk retrieval."
                )
                raw_hits = []

        evidence_list: List[RetrievedEvidence] = []
        if raw_hits:
            vector_ids = [str(h.get("vector_id") or h.get("chunk_id")) for h in raw_hits]
            db_chunks = (
                db.query(DocumentChunk)
                .filter(
                    DocumentChunk.user_id == state.user_id,
                    DocumentChunk.vector_id.in_(vector_ids),
                )
                .all()
            )
            chunk_map = {c.vector_id: c for c in db_chunks}

            for idx, hit in enumerate(raw_hits):
                vec_id = str(hit.get("vector_id") or hit.get("chunk_id"))
                db_ch = chunk_map.get(vec_id)
                doc_id = int(hit["document_id"])
                evidence_list.append(
                    RetrievedEvidence(
                        evidence_id=f"Ev-{idx}",
                        document_id=doc_id,
                        document_name=doc_names.get(doc_id, f"Document #{doc_id}"),
                        chunk_id=vec_id,
                        db_chunk_id=db_ch.id if db_ch else None,
                        chunk_index=hit.get("chunk_index"),
                        page_number=hit.get("page_number"),
                        relevance_score=round(max(0.0, min(1.0, float(hit.get("relevance_score", 0.0)))), 4),
                        content=str(hit.get("content") or ""),
                    )
                )
        elif retrieval_mode == "lexical_fallback" or (
            ready_doc_ids and state.intent in {"compare", "analyze", "contradictions", "extract"}
        ):
            evidence_list = self._lexical_fallback(state, db, doc_names)
            if evidence_list and retrieval_mode == "semantic":
                retrieval_mode = "representative_chunks"

        # Merge any OCR evidence already added during OCRAgent execution
        ocr_evidence = [e for e in state.evidence if e.evidence_id.startswith("ocr-")]
        combined = evidence_list + ocr_evidence
        # Re-index evidence labels deterministically for downstream prompts
        for idx, ev in enumerate(combined):
            ev.evidence_id = f"Ev-{idx}"
        state.evidence = combined

        citations = [
            Citation(
                document_id=ev.document_id,
                document_name=ev.document_name,
                chunk_id=ev.chunk_id,
                db_chunk_id=ev.db_chunk_id,
                page_number=ev.page_number,
                relevance_score=ev.relevance_score,
                supporting_excerpt=ev.content[:400],
            )
            for ev in combined
        ]

        distinct_docs = len({ev.document_id for ev in combined})
        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=f"Retrieved {len(combined)} evidence passage(s) across {distinct_docs} document(s) ({retrieval_mode}).",
            data={
                "evidence_count": len(combined),
                "documents_covered": distinct_docs,
                "retrieval_mode": retrieval_mode,
            },
            citations=citations,
            warnings=warnings,
        )
