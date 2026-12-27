from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

AgentName = Literal[
    "orchestrator",
    "extraction",
    "ocr",
    "research",
    "analysis",
    "summarization",
    "comparison",
    "verification",
]

AgentStatusValue = Literal["pending", "running", "completed", "skipped", "failed", "cancelled"]


class Citation(BaseModel):
    """Traceable reference to an exact document chunk and page."""

    document_id: int
    document_name: str = ""
    chunk_id: Optional[str] = None
    db_chunk_id: Optional[int] = None
    page_number: Optional[int] = None
    relevance_score: Optional[float] = None
    supporting_excerpt: str = ""
    verified: bool = False


class RetrievedEvidence(BaseModel):
    """Ranked evidence item returned by the Research & Retrieval Agent."""

    evidence_id: str
    document_id: int
    document_name: str = ""
    chunk_id: str
    db_chunk_id: Optional[int] = None
    chunk_index: Optional[int] = None
    page_number: Optional[int] = None
    relevance_score: float = Field(ge=0.0, le=1.0)
    content: str


class ExtractedPage(BaseModel):
    """Normalized page content produced by Extraction or OCR agents."""

    page_number: int = Field(ge=1)
    text: str
    section_title: Optional[str] = None
    extraction_source: Literal["text", "ocr", "mixed", "indexed"] = "text"
    headings: List[str] = Field(default_factory=list)
    table_like_lines: int = 0
    uncertainty: Optional[str] = None


class DocumentContext(BaseModel):
    """Compact document metadata and extraction status shared across agents."""

    document_id: int
    display_name: str
    file_type: str
    size_bytes: int = 0
    page_count: int = 0
    status: str = "Ready"
    storage_path: Optional[str] = None
    needs_ocr: bool = False
    ocr_pages: List[int] = Field(default_factory=list)
    ocr_completed: bool = False
    ocr_warnings: List[str] = Field(default_factory=list)
    extraction_source: str = "indexed"
    headings: List[str] = Field(default_factory=list)
    table_count_estimate: int = 0
    chunk_count: int = 0
    total_chars: int = 0
    extraction_error: Optional[str] = None


class ComparisonRow(BaseModel):
    """Structured row in a multi-document comparison table."""

    dimension: str
    values: Dict[str, str] = Field(default_factory=dict)
    assessment: str = ""
    citations: List[Citation] = Field(default_factory=list)


class VerificationReport(BaseModel):
    """Result of validating generated claims and citations against source evidence."""

    verified: bool = True
    groundedness_score: float = Field(default=1.0, ge=0.0, le=1.0)
    total_citations_checked: int = 0
    valid_citations: int = 0
    fabricated_citations: int = 0
    invalid_page_references: int = 0
    unsupported_claims: List[str] = Field(default_factory=list)
    insufficient_evidence: bool = False
    notes: List[str] = Field(default_factory=list)


class AgentExecutionStatus(BaseModel):
    """Real execution telemetry for one agent within a workflow."""

    agent: AgentName
    label: str
    status: AgentStatusValue = "pending"
    message: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    duration_ms: Optional[int] = None
    attempts: int = 0
    error: Optional[str] = None


class AgentRequest(BaseModel):
    """Typed input envelope passed to any specialised agent."""

    workflow_id: str
    user_id: int
    task: str
    intent: str = "qa"
    document_ids: List[int] = Field(default_factory=list)
    parameters: Dict[str, Any] = Field(default_factory=dict)


class AgentResponse(BaseModel):
    """Typed output envelope returned by any specialised agent."""

    agent: AgentName
    status: AgentStatusValue
    summary: str = ""
    data: Dict[str, Any] = Field(default_factory=dict)
    citations: List[Citation] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    error: Optional[str] = None
    duration_ms: int = 0
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
