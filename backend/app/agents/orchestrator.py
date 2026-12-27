from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, Optional

from sqlalchemy.orm import Session

from app.agents.analysis_agent import AnalysisAgent
from app.agents.base import BaseAgent
from app.agents.comparison_agent import ComparisonAgent
from app.agents.extraction_agent import DocumentExtractionAgent
from app.agents.ocr_agent import OCRAgent
from app.agents.research_agent import ResearchAgent
from app.agents.summarization_agent import SummarizationAgent
from app.agents.verification_agent import VerificationAgent
from app.orchestration.graph import CancelCheck, StateCallback, WorkflowGraph
from app.orchestration.router import route_task
from app.orchestration.state import create_workflow_state
from app.schemas.agent_schemas import AgentName, AgentResponse
from app.schemas.workflow_schemas import (
    SummaryMode,
    WorkflowIntent,
    WorkflowState,
)
from app.services.llm_provider import LLMProvider


class OrchestratorAgent(BaseAgent):
    """Central coordinator that classifies intent, plans minimal agents, executes graph, and synthesizes output."""

    name = "orchestrator"
    label = "Coordinating workflow"
    default_timeout_seconds = 180.0
    max_retries = 0

    def __init__(self, llm_provider: Optional[LLMProvider] = None) -> None:
        self._llm_provider = llm_provider
        self._agents: Dict[AgentName, BaseAgent] = {
            "extraction": DocumentExtractionAgent(),
            "ocr": OCRAgent(),
            "research": ResearchAgent(),
            "analysis": AnalysisAgent(llm_provider=llm_provider),
            "summarization": SummarizationAgent(llm_provider=llm_provider),
            "comparison": ComparisonAgent(llm_provider=llm_provider),
            "verification": VerificationAgent(),
        }
        self._graph = WorkflowGraph(self._agents)

    def _synthesize_final_answer(self, state: WorkflowState) -> str:
        """Produces a cohesive, honest final response from completed agent artifacts."""
        if state.intent == "extract" and not state.draft_answer:
            lines = [f"Extracted metadata and references across {len(state.documents)} document(s):"]
            for doc in state.documents:
                detail = f"- **{doc.display_name}** ({doc.file_type.upper()}, {doc.page_count} page(s))"
                if doc.headings:
                    detail += f" — headings: {', '.join(doc.headings[:5])}"
                if doc.table_count_estimate:
                    detail += f" — ~{doc.table_count_estimate} table-like line(s)"
                lines.append(detail)
            if state.evidence:
                lines.append(f"\nRetrieved {len(state.evidence)} relevant excerpt(s) matching your request.")
            return "\n".join(lines)

        if state.comparison and state.comparison.get("overview"):
            parts = [str(state.comparison["overview"]).strip()]
            if state.comparison.get("recommendation"):
                parts.append(f"\n**Assessment:** {state.comparison['recommendation']}")
            return "\n".join(parts)

        if state.summary and state.summary.get("executive_summary"):
            return str(state.summary["executive_summary"]).strip()

        if state.draft_answer:
            return state.draft_answer.strip()

        if state.analysis and state.analysis.get("direct_answer"):
            return str(state.analysis["direct_answer"]).strip()

        return "Workflow completed, but no extractable answer was produced for the selected documents."

    def run_workflow(
        self,
        *,
        workflow_id: str,
        user_id: int,
        task: str,
        document_ids: list[int],
        db: Session,
        explicit_intent: Optional[WorkflowIntent] = None,
        summary_mode: SummaryMode = "executive",
        top_k: int = 8,
        similarity_threshold: float = 0.12,
        on_state_change: Optional[StateCallback] = None,
        is_cancelled: Optional[CancelCheck] = None,
        agent_timeout_seconds: Optional[float] = None,
    ) -> WorkflowState:
        """Plans and executes a complete multi-agent workflow end-to-end."""
        intent, plan, resolved_mode = route_task(
            task,
            num_documents=len(document_ids),
            explicit_intent=explicit_intent,
            requested_summary_mode=summary_mode,
        )
        state = create_workflow_state(
            workflow_id=workflow_id,
            user_id=user_id,
            task=task,
            intent=intent,
            plan=plan,
            selected_document_ids=document_ids,
            summary_mode=resolved_mode,
            top_k=top_k,
            similarity_threshold=similarity_threshold,
        )
        state.started_at = datetime.now(timezone.utc)

        self._graph.run(
            state,
            db,
            on_state_change=on_state_change,
            is_cancelled=is_cancelled,
            default_timeout_seconds=agent_timeout_seconds,
        )

        if state.status not in {"failed", "cancelled"}:
            state.final_answer = self._synthesize_final_answer(state)
            state.status = "completed"
            state.current_step = "Completed"

        state.completed_at = datetime.now(timezone.utc)
        if on_state_change is not None:
            on_state_change(state)
        return state

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        """Direct BaseAgent entrypoint executing the planned graph on an existing state."""
        if not state.plan:
            intent, plan, resolved_mode = route_task(
                state.task,
                num_documents=len(state.selected_document_ids),
                explicit_intent=state.intent,
                requested_summary_mode=state.summary_mode,
            )
            state.intent = intent
            state.plan = plan
            state.summary_mode = resolved_mode
        self._graph.run(state, db)
        if state.status not in {"failed", "cancelled"}:
            state.final_answer = self._synthesize_final_answer(state)
            state.status = "completed"
            state.current_step = "Completed"
        return AgentResponse(
            agent=self.name,
            status="completed" if state.status == "completed" else state.status,
            summary=state.current_step,
            data={"intent": state.intent, "plan": state.plan},
            citations=state.citations,
            warnings=state.warnings,
            error=state.error_message,
        )
