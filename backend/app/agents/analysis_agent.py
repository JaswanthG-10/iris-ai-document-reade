from __future__ import annotations

from typing import List, Optional

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.schemas.agent_schemas import AgentResponse, Citation, RetrievedEvidence
from app.schemas.workflow_schemas import WorkflowState
from app.services.llm_provider import LLMProvider, get_llm_provider, neutralize_untrusted_text


def _format_evidence_block(evidence: List[RetrievedEvidence]) -> str:
    parts = []
    for ev in evidence:
        safe = neutralize_untrusted_text(ev.content)
        page_label = ev.page_number if ev.page_number is not None else "N/A"
        parts.append(
            f"--- START DOCUMENT CHUNK [{ev.evidence_id}] ---\n"
            f"Document ID: {ev.document_id} ({ev.document_name})\n"
            f"Page: {page_label} | Relevance: {ev.relevance_score:.3f}\n"
            f"{safe}\n"
            f"--- END DOCUMENT CHUNK [{ev.evidence_id}] ---"
        )
    return "\n\n".join(parts)


class AnalysisAgent(BaseAgent):
    """Analyzes evidence to identify patterns, trends, contradictions, facts vs interpretations."""

    name = "analysis"
    label = "Analysing content"
    default_timeout_seconds = 60.0
    max_retries = 1

    def __init__(self, llm_provider: Optional[LLMProvider] = None) -> None:
        self._llm = llm_provider

    @property
    def llm(self) -> LLMProvider:
        return self._llm or get_llm_provider()

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        if not state.evidence:
            state.analysis = {
                "direct_answer": "I couldn't find enough evidence in your selected documents to answer this request.",
                "facts": [],
                "interpretations": [],
                "patterns": [],
                "contradictions": [],
                "concepts_explained": [],
            }
            state.draft_answer = state.analysis["direct_answer"]
            return AgentResponse(
                agent=self.name,
                status="completed",
                summary="Insufficient evidence available for analysis.",
                data=state.analysis,
                warnings=["No evidence passages retrieved."],
            )

        evidence_block = _format_evidence_block(state.evidence)
        system_prompt = (
            "You are the Iris AI Analysis Agent. Analyze ONLY the retrieved evidence chunks.\n"
            "Separate verifiable FACTS (with exact evidence IDs like [Ev-0]) from INTERPRETATIONS.\n"
            "Identify patterns, trends, contradictions, and explain complex concepts clearly.\n"
            "If evidence is insufficient, say so explicitly and do NOT fabricate facts or citations.\n"
            "Return ONLY a JSON object with this schema:\n"
            "{\n"
            '  "direct_answer": "Clear synthesized answer with inline citations like [Ev-0].",\n'
            '  "facts": [{"statement": "...", "evidence_ids": ["Ev-0"]}],\n'
            '  "interpretations": ["Reasoned interpretation clearly labeled as interpretation"],\n'
            '  "patterns": ["Pattern or trend observed across evidence"],\n'
            '  "contradictions": [{"description": "...", "evidence_ids": ["Ev-0", "Ev-1"]}],\n'
            '  "concepts_explained": [{"concept": "...", "explanation": "..."}]\n'
            "}"
        )
        user_prompt = (
            f"TASK: {state.task}\nINTENT: {state.intent}\n\n"
            f"=== RETRIEVED EVIDENCE ===\n{evidence_block}"
        )

        result = self.llm.generate_json(system_prompt, user_prompt, temperature=0.1, max_output_tokens=2048)

        # Build traceable citations from referenced evidence IDs
        ev_map = {ev.evidence_id: ev for ev in state.evidence}
        cited_ids: List[str] = []
        for fact in result.get("facts") or []:
            if isinstance(fact, dict):
                for eid in fact.get("evidence_ids") or []:
                    if eid in ev_map and eid not in cited_ids:
                        cited_ids.append(eid)
        for contradiction in result.get("contradictions") or []:
            if isinstance(contradiction, dict):
                for eid in contradiction.get("evidence_ids") or []:
                    if eid in ev_map and eid not in cited_ids:
                        cited_ids.append(eid)
        direct_answer = str(result.get("direct_answer") or "").strip()
        for eid in ev_map:
            if f"[{eid}]" in direct_answer and eid not in cited_ids:
                cited_ids.append(eid)
        if not cited_ids and direct_answer and "couldn't find enough evidence" not in direct_answer.lower():
            cited_ids = [ev.evidence_id for ev in state.evidence[:3]]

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
            for eid in cited_ids
        ]

        analysis_payload = {
            "direct_answer": direct_answer,
            "facts": result.get("facts") if isinstance(result.get("facts"), list) else [],
            "interpretations": result.get("interpretations") if isinstance(result.get("interpretations"), list) else [],
            "patterns": result.get("patterns") if isinstance(result.get("patterns"), list) else [],
            "contradictions": result.get("contradictions") if isinstance(result.get("contradictions"), list) else [],
            "concepts_explained": result.get("concepts_explained") if isinstance(result.get("concepts_explained"), list) else [],
        }
        state.analysis = analysis_payload
        if not state.draft_answer:
            state.draft_answer = direct_answer
        if citations:
            state.citations = citations

        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=(
                f"Identified {len(analysis_payload['facts'])} fact(s), "
                f"{len(analysis_payload['patterns'])} pattern(s), "
                f"and {len(analysis_payload['contradictions'])} contradiction(s)."
            ),
            data=analysis_payload,
            citations=citations,
        )
