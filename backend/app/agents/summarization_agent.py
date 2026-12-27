from __future__ import annotations

from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.models.document import DocumentChunk
from app.schemas.agent_schemas import AgentResponse, Citation
from app.schemas.workflow_schemas import SummaryMode, WorkflowState
from app.services.llm_provider import LLMProvider, get_llm_provider, neutralize_untrusted_text

MODE_INSTRUCTIONS: Dict[SummaryMode, str] = {
    "executive": "Write a crisp executive summary highlighting core conclusions, scope, and impact.",
    "short": "Write a concise summary in 3-4 sentences capturing only the highest-signal points.",
    "detailed": "Write a thorough, well-structured summary preserving key metrics, methods, and nuance.",
    "section_wise": "Organize the summary section by section matching the document flow and topics.",
    "key_findings": "Focus on concrete, evidence-backed findings with inline [chunk_id] references.",
    "definitions": "Extract and clearly define important technical terms, acronyms, and concepts.",
    "action_items": "Extract concrete action items, recommendations, deadlines, and owners if stated.",
    "study_notes": "Create structured study notes with core ideas, definitions, takeaways, and review points.",
}


class SummarizationAgent(BaseAgent):
    """Generates structured summaries across executive, short, detailed, section-wise, and study modes."""

    name = "summarization"
    label = "Summarising documents"
    default_timeout_seconds = 75.0
    max_retries = 1

    def __init__(self, llm_provider: Optional[LLMProvider] = None) -> None:
        self._llm = llm_provider

    @property
    def llm(self) -> LLMProvider:
        return self._llm or get_llm_provider()

    def _collect_chunks(self, state: WorkflowState, db: Session) -> List[dict]:
        """Collects compact chunk records for selected documents (or OCR evidence if unindexed)."""
        doc_names = {d.document_id: d.display_name for d in state.documents}
        items: List[dict] = []

        if state.selected_document_ids:
            db_chunks = (
                db.query(DocumentChunk)
                .filter(
                    DocumentChunk.user_id == state.user_id,
                    DocumentChunk.document_id.in_(state.selected_document_ids),
                )
                .order_by(DocumentChunk.document_id.asc(), DocumentChunk.chunk_index.asc())
                .limit(60)
                .all()
            )
            for ch in db_chunks:
                items.append(
                    {
                        "document_id": ch.document_id,
                        "document_name": doc_names.get(ch.document_id, f"Document #{ch.document_id}"),
                        "db_chunk_id": ch.id,
                        "chunk_id": ch.vector_id,
                        "page_number": ch.page_number,
                        "content": ch.content or "",
                    }
                )

        if not items and state.evidence:
            for ev in state.evidence:
                items.append(
                    {
                        "document_id": ev.document_id,
                        "document_name": ev.document_name,
                        "db_chunk_id": ev.db_chunk_id,
                        "chunk_id": ev.chunk_id,
                        "page_number": ev.page_number,
                        "content": ev.content,
                    }
                )
        return items

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        chunks = self._collect_chunks(state, db)
        if not chunks:
            msg = "No extractable content was available to summarize for the selected documents."
            state.summary = {
                "mode": state.summary_mode,
                "executive_summary": msg,
                "sections": [],
                "key_findings": [],
                "definitions": [],
                "action_items": [],
                "study_notes": [],
            }
            state.draft_answer = msg
            return AgentResponse(
                agent=self.name,
                status="completed",
                summary=msg,
                data=state.summary,
                warnings=["No indexed chunks or OCR text available."],
            )

        # Group into bounded batches to avoid exceeding model context limits
        max_chars = 14000
        blocks: List[str] = []
        included_chunks: List[dict] = []
        used_chars = 0
        for idx, ch in enumerate(chunks):
            label = f"Sum-{idx}"
            ch["_label"] = label
            safe_text = neutralize_untrusted_text(ch["content"][:1800])
            block = (
                f"[CHUNK ref={label} doc_id={ch['document_id']} doc=\"{ch['document_name']}\" "
                f"page={ch['page_number'] if ch['page_number'] is not None else 'N/A'}]\n"
                f"{safe_text}\n[/CHUNK]"
            )
            if included_chunks and used_chars + len(block) > max_chars:
                break
            blocks.append(block)
            included_chunks.append(ch)
            used_chars += len(block)

        mode = state.summary_mode
        mode_guide = MODE_INSTRUCTIONS.get(mode, MODE_INSTRUCTIONS["executive"])

        system_prompt = (
            "You are the Iris AI Summarization Agent.\n"
            f"Summary mode: {mode}. Instruction: {mode_guide}\n"
            "Use ONLY facts supported by the provided [CHUNK ...] blocks.\n"
            "Cite sources using the exact `ref` values (e.g. [Sum-0], [Sum-1]). Never invent refs or page numbers.\n"
            "Return ONLY a JSON object with this schema:\n"
            "{\n"
            '  "summary": "Primary formatted summary matching the requested mode.",\n'
            '  "sections": [{"title": "...", "content": "...", "refs": ["Sum-0"]}],\n'
            '  "key_findings": [{"finding": "...", "refs": ["Sum-0"]}],\n'
            '  "definitions": [{"term": "...", "definition": "..."}],\n'
            '  "action_items": ["..."],\n'
            '  "study_notes": ["..."]\n'
            "}"
        )
        user_prompt = (
            f"USER TASK: {state.task}\n\n"
            f"=== DOCUMENT CONTENT ({len(included_chunks)}/{len(chunks)} chunks) ===\n"
            + "\n\n".join(blocks)
        )

        result = self.llm.generate_json(system_prompt, user_prompt, temperature=0.15, max_output_tokens=2200)

        ref_map = {ch["_label"]: ch for ch in included_chunks}
        cited_refs: List[str] = []
        primary_summary = str(result.get("summary") or "").strip()
        for ref_key in ref_map:
            if f"[{ref_key}]" in primary_summary and ref_key not in cited_refs:
                cited_refs.append(ref_key)
        for sec in result.get("sections") or []:
            if isinstance(sec, dict):
                for rk in sec.get("refs") or []:
                    if rk in ref_map and rk not in cited_refs:
                        cited_refs.append(rk)
        for kf in result.get("key_findings") or []:
            if isinstance(kf, dict):
                for rk in kf.get("refs") or []:
                    if rk in ref_map and rk not in cited_refs:
                        cited_refs.append(rk)
        if not cited_refs and included_chunks:
            cited_refs = [ch["_label"] for ch in included_chunks[:3]]

        citations = [
            Citation(
                document_id=ref_map[rk]["document_id"],
                document_name=ref_map[rk]["document_name"],
                chunk_id=ref_map[rk]["chunk_id"],
                db_chunk_id=ref_map[rk]["db_chunk_id"],
                page_number=ref_map[rk]["page_number"],
                supporting_excerpt=ref_map[rk]["content"][:400],
            )
            for rk in cited_refs
        ]

        summary_payload = {
            "mode": mode,
            "executive_summary": primary_summary,
            "sections": result.get("sections") if isinstance(result.get("sections"), list) else [],
            "key_findings": result.get("key_findings") if isinstance(result.get("key_findings"), list) else [],
            "definitions": result.get("definitions") if isinstance(result.get("definitions"), list) else [],
            "action_items": result.get("action_items") if isinstance(result.get("action_items"), list) else [],
            "study_notes": result.get("study_notes") if isinstance(result.get("study_notes"), list) else [],
            "chunks_covered": len(included_chunks),
            "total_chunks": len(chunks),
        }
        state.summary = summary_payload
        state.draft_answer = primary_summary
        state.citations = citations

        warnings: List[str] = []
        if len(included_chunks) < len(chunks):
            warnings.append(
                f"Summary bounded to {len(included_chunks)} of {len(chunks)} chunks for context budget."
            )

        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=f"Generated {mode.replace('_', ' ')} summary covering {len(included_chunks)} chunk(s).",
            data=summary_payload,
            citations=citations,
            warnings=warnings,
        )
