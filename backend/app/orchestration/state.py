from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List

from app.schemas.agent_schemas import AgentExecutionStatus, AgentName, AgentStatusValue
from app.schemas.workflow_schemas import SummaryMode, WorkflowIntent, WorkflowState

AGENT_LABELS: Dict[AgentName, str] = {
    "orchestrator": "Coordinating workflow",
    "extraction": "Extracting documents",
    "ocr": "Processing OCR",
    "research": "Retrieving evidence",
    "analysis": "Analysing content",
    "summarization": "Summarising documents",
    "comparison": "Comparing documents",
    "verification": "Verifying results",
}


def build_initial_statuses(plan: List[AgentName]) -> List[AgentExecutionStatus]:
    """Initializes real pending execution telemetry records for the planned agents."""
    return [
        AgentExecutionStatus(
            agent=agent_name,
            label=AGENT_LABELS.get(agent_name, agent_name.title()),
            status="pending",
        )
        for agent_name in plan
    ]


def create_workflow_state(
    *,
    workflow_id: str,
    user_id: int,
    task: str,
    intent: WorkflowIntent,
    plan: List[AgentName],
    selected_document_ids: List[int],
    summary_mode: SummaryMode = "executive",
    top_k: int = 8,
    similarity_threshold: float = 0.12,
) -> WorkflowState:
    """Creates a typed WorkflowState with initialized pending agent statuses."""
    return WorkflowState(
        workflow_id=workflow_id,
        user_id=user_id,
        task=task,
        intent=intent,
        summary_mode=summary_mode,
        top_k=top_k,
        similarity_threshold=similarity_threshold,
        selected_document_ids=list(dict.fromkeys(selected_document_ids)),
        plan=plan,
        status="queued",
        current_step="Queued",
        agent_statuses=build_initial_statuses(plan),
    )


def update_agent_status(
    state: WorkflowState,
    agent_name: AgentName,
    status: AgentStatusValue,
    *,
    message: str | None = None,
    error: str | None = None,
    duration_ms: int | None = None,
) -> None:
    """Updates an agent's execution telemetry record in-place."""
    now = datetime.now(timezone.utc)
    for rec in state.agent_statuses:
        if rec.agent == agent_name:
            if status == "running":
                rec.started_at = rec.started_at or now
                rec.attempts += 1
            if status in {"completed", "skipped", "failed", "cancelled"}:
                rec.completed_at = now
            rec.status = status
            if message is not None:
                rec.message = message
            if error is not None:
                rec.error = error
            if duration_ms is not None:
                rec.duration_ms = duration_ms
            break
