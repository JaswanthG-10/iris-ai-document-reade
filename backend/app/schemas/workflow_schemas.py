from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.agent_schemas import (
    AgentExecutionStatus,
    AgentName,
    AgentResponse,
    Citation,
    ComparisonRow,
    DocumentContext,
    RetrievedEvidence,
    VerificationReport,
)

WorkflowIntent = Literal[
    "summarize",
    "compare",
    "analyze",
    "research",
    "qa",
    "extract",
    "contradictions",
]

WorkflowStatusValue = Literal[
    "queued",
    "running",
    "completed",
    "failed",
    "cancelled",
]

SummaryMode = Literal[
    "executive",
    "short",
    "detailed",
    "section_wise",
    "key_findings",
    "definitions",
    "action_items",
    "study_notes",
]


class WorkflowRequest(BaseModel):
    """API payload to launch a multi-agent document intelligence workflow."""

    task: str = Field(..., min_length=2, max_length=4000, description="User instruction or question")
    document_ids: Optional[List[int]] = Field(
        default=None,
        description="Optional list of owned document IDs to scope the workflow to",
    )
    intent: Optional[WorkflowIntent] = Field(
        default=None,
        description="Optional explicit intent override; auto-classified by Orchestrator if omitted",
    )
    summary_mode: SummaryMode = Field(
        default="executive",
        description="Summary style when summarization agent is invoked",
    )
    top_k: int = Field(default=8, ge=1, le=25)
    similarity_threshold: float = Field(default=0.12, ge=0.0, le=1.0)
    run_sync: bool = Field(
        default=False,
        description="If true, execute inline and return completed result immediately",
    )


class WorkflowState(BaseModel):
    """Mutable shared state passed through the orchestration graph."""

    workflow_id: str
    user_id: int
    task: str
    intent: WorkflowIntent = "qa"
    summary_mode: SummaryMode = "executive"
    top_k: int = 8
    similarity_threshold: float = 0.12
    selected_document_ids: List[int] = Field(default_factory=list)
    plan: List[AgentName] = Field(default_factory=list)
    status: WorkflowStatusValue = "queued"
    current_step: str = "Queued"
    cancel_requested: bool = False

    # Shared artifacts populated by specialised agents (compact references, not raw full dumps)
    documents: List[DocumentContext] = Field(default_factory=list)
    evidence: List[RetrievedEvidence] = Field(default_factory=list)
    extraction_notes: List[str] = Field(default_factory=list)
    analysis: Optional[Dict[str, Any]] = None
    summary: Optional[Dict[str, Any]] = None
    comparison: Optional[Dict[str, Any]] = None
    comparison_table: List[ComparisonRow] = Field(default_factory=list)
    draft_answer: str = ""
    final_answer: str = ""
    citations: List[Citation] = Field(default_factory=list)
    verification: Optional[VerificationReport] = None

    # Execution telemetry
    agent_statuses: List[AgentExecutionStatus] = Field(default_factory=list)
    agent_outputs: List[AgentResponse] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    error_message: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class WorkflowSummary(BaseModel):
    """Lightweight status view for listing and polling workflows."""

    workflow_id: str
    task: str
    intent: WorkflowIntent
    status: WorkflowStatusValue
    current_step: str
    selected_document_ids: List[int] = Field(default_factory=list)
    plan: List[AgentName] = Field(default_factory=list)
    agent_statuses: List[AgentExecutionStatus] = Field(default_factory=list)
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    completed_at: Optional[datetime] = None


class WorkflowResult(WorkflowSummary):
    """Full result payload returned when inspecting a completed (or failed) workflow."""

    final_answer: str = ""
    documents: List[DocumentContext] = Field(default_factory=list)
    citations: List[Citation] = Field(default_factory=list)
    verification: Optional[VerificationReport] = None
    summary: Optional[Dict[str, Any]] = None
    analysis: Optional[Dict[str, Any]] = None
    comparison: Optional[Dict[str, Any]] = None
    comparison_table: List[ComparisonRow] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    agent_outputs: List[AgentResponse] = Field(default_factory=list)
    evidence_count: int = 0
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class WorkflowCancelResponse(BaseModel):
    """Response for cooperative workflow cancellation."""

    workflow_id: str
    status: WorkflowStatusValue
    message: str
