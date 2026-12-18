from typing import List, Literal, Optional
from pydantic import BaseModel, Field


SummaryStyle = Literal["Executive", "Bullet", "Academic", "Business", "One-line"]


class SummaryRequest(BaseModel):
    style: SummaryStyle = Field("Executive", description="Summary presentation style")
    batch_chars: Optional[int] = Field(
        None,
        ge=1000,
        le=60000,
        description="Optional override for map-stage character batch size",
    )


class MultiDocSummaryRequest(SummaryRequest):
    document_ids: Optional[List[int]] = Field(
        None,
        description="Document IDs to summarize. If null/empty, summarizes all Ready user documents.",
    )


class SummaryFinding(BaseModel):
    finding: str
    chunk_id: Optional[int] = None
    document_id: Optional[int] = None
    page_number: Optional[int] = None
    supported: bool = True


class SummaryCitation(BaseModel):
    document_id: int
    document_name: str
    chunk_id: int
    vector_id: str
    page_number: Optional[int] = None
    supporting_excerpt: str


class SummaryMetadata(BaseModel):
    model_name: str
    style: str
    total_documents: int
    total_chunks: int
    chunks_processed: int
    total_pages: int
    batches_processed: int
    reduce_passes: int
    coverage_ratio: float
    quality_checks_passed: bool
    warnings: List[str] = []
    processing_time_ms: int


class DocumentSummaryResponse(BaseModel):
    document_id: Optional[int] = None
    document_ids: List[int] = []
    document_title: str
    executive_summary: str
    key_findings: List[SummaryFinding] = []
    important_topics: List[str] = []
    important_dates: List[str] = []
    entities: List[str] = []
    conclusions: str
    citations: List[SummaryCitation] = []
    unsupported_claims: List[str] = []
    metadata: SummaryMetadata
