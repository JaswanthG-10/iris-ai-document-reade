from __future__ import annotations

from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.schemas.agent_schemas import AgentResponse, Citation, ComparisonRow, RetrievedEvidence
from app.schemas.workflow_schemas import WorkflowState
from app.services.llm_provider import LLMProvider, get_llm_provider, neutralize_untrusted_text


class ComparisonAgent(BaseAgent):
    """Compares multiple documents across methodologies, findings, metrics, and conflicts."""

    name = "comparison"
    label = "Comparing documents"
    default_timeout_seconds = 70.0
    max_retries = 1

    def __init__(self, llm_provider: Optional[LLMProvider] = None) -> None:
        self._llm = llm_provider

    @property
    def llm(self) -> LLMProvider:
        return self._llm or get_llm_provider()

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        # Group evidence by document
        by_doc: Dict[int, List[RetrievedEvidence]] = {}
        for ev in state.evidence:
            by_doc.setdefault(ev.document_id, []).append(ev)

        if len(by_doc) < 2:
            doc_names = [d.display_name for d in state.documents]
            msg = (
                "At least two documents with extractable evidence are required for a multi-document comparison. "
                f"Currently covered documents: {len(by_doc)} ({', '.join(doc_names) or 'none'})."
            )
            state.comparison = {
                "overview": msg,
                "similarities": [],
                "differences": [],
                "conflicts": [],
                "numeric_comparisons": [],
                "recommendation": "",
                "table": [],
            }
            if not state.draft_answer:
                state.draft_answer = msg
            return AgentResponse(
                agent=self.name,
                status="completed",
                summary="Comparison requires at least two documents with evidence.",
                data=state.comparison,
                warnings=[msg],
            )

        ev_map = {ev.evidence_id: ev for ev in state.evidence}
        doc_sections: List[str] = []
        for doc_id, ev_list in sorted(by_doc.items()):
            doc_name = ev_list[0].document_name or f"Document #{doc_id}"
            chunks_txt = "\n".join(
                f"  [{ev.evidence_id}] (page {ev.page_number if ev.page_number is not None else 'N/A'}): "
                f"{neutralize_untrusted_text(ev.content[:900])}"
                for ev in ev_list[:5]
            )
            doc_sections.append(f"=== DOCUMENT {doc_id}: {doc_name} ===\n{chunks_txt}")

        system_prompt = (
            "You are the Iris AI Comparison Agent.\n"
            "Compare the provided documents strictly using the retrieved evidence chunks.\n"
            "Identify similarities, differences, methodologies, numerical metrics, and conflicting claims.\n"
            "Reference evidence IDs (e.g. [Ev-0], [Ev-2]) for every factual comparison.\n"
            "Return ONLY a JSON object with this schema:\n"
            "{\n"
            '  "overview": "Concise synthesis answering the comparison task with inline [Ev-i] citations.",\n'
            '  "similarities": ["..."],\n'
            '  "differences": ["..."],\n'
            '  "conflicts": [{"topic": "...", "description": "...", "evidence_ids": ["Ev-0", "Ev-1"]}],\n'
            '  "numeric_comparisons": [{"metric": "...", "details": "..."}],\n'
            '  "recommendation": "Evidence-grounded assessment of the best approach or tradeoff, if applicable.",\n'
            '  "table": [\n'
            '    {"dimension": "Methodology", "values": {"doc_name": "..."}, "assessment": "...", "evidence_ids": ["Ev-0"]}\n'
            "  ]\n"
            "}"
        )
        user_prompt = f"TASK: {state.task}\n\n" + "\n\n".join(doc_sections)

        result = self.llm.generate_json(system_prompt, user_prompt, temperature=0.1, max_output_tokens=2400)

        rows: List[ComparisonRow] = []
        used_eids: List[str] = []
        raw_table = result.get("table")
        if isinstance(raw_table, list):
            for raw_row in raw_table:
                if not isinstance(raw_row, dict):
                    continue
                row_eids = [
                    eid for eid in (raw_row.get("evidence_ids") or []) if eid in ev_map
                ]
                for eid in row_eids:
                    if eid not in used_eids:
                        used_eids.append(eid)
                row_citations = [
                    Citation(
                        document_id=ev_map[eid].document_id,
                        document_name=ev_map[eid].document_name,
                        chunk_id=ev_map[eid].chunk_id,
                        db_chunk_id=ev_map[eid].db_chunk_id,
                        page_number=ev_map[eid].page_number,
                        relevance_score=ev_map[eid].relevance_score,
                        supporting_excerpt=ev_map[eid].content[:300],
                    )
                    for eid in row_eids
                ]
                values_dict = raw_row.get("values") if isinstance(raw_row.get("values"), dict) else {}
                rows.append(
                    ComparisonRow(
                        dimension=str(raw_row.get("dimension") or "Criterion"),
                        values={str(k): str(v) for k, v in values_dict.items()},
                        assessment=str(raw_row.get("assessment") or ""),
                        citations=row_citations,
                    )
                )

        overview = str(result.get("overview") or "").strip()
        for eid in ev_map:
            if f"[{eid}]" in overview and eid not in used_eids:
                used_eids.append(eid)
        if not used_eids:
            # Cite top evidence from each compared document
            for ev_list in by_doc.values():
                if ev_list:
                    used_eids.append(ev_list[0].evidence_id)

        citations = [
            Citation(
                document_id=ev_map[eid].document_id,
                document_name=ev_map[eid].document_name,
                chunk_id=ev_map[eid].chunk_id,
                db_chunk_id=ev_map[eid].db_chunk_id,
                page_number=ev_map[eid].page_number,
                relevance_score=ev_map[eid].relevance_score,
                supporting_excerpt=ev_map[eid].content[:400],
            )
            for eid in used_eids
        ]

        comparison_payload = {
            "overview": overview,
            "similarities": result.get("similarities") if isinstance(result.get("similarities"), list) else [],
            "differences": result.get("differences") if isinstance(result.get("differences"), list) else [],
            "conflicts": result.get("conflicts") if isinstance(result.get("conflicts"), list) else [],
            "numeric_comparisons": (
                result.get("numeric_comparisons")
                if isinstance(result.get("numeric_comparisons"), list)
                else []
            ),
            "recommendation": str(result.get("recommendation") or "").strip(),
            "table": [r.model_dump() for r in rows],
        }
        state.comparison = comparison_payload
        state.comparison_table = rows
        state.draft_answer = overview or state.draft_answer
        state.citations = citations

        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=(
                f"Compared {len(by_doc)} document(s) across {len(rows)} dimension(s); "
                f"found {len(comparison_payload['conflicts'])} conflict(s)."
            ),
            data=comparison_payload,
            citations=citations,
        )
