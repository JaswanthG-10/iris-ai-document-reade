from datetime import datetime
from pydantic import BaseModel, Field
from typing import List, Optional


class ProcessingJobResponse(BaseModel):
    id: int
    document_id: int
    stage: str
    status: str
    started_at: datetime
    completed_at: Optional[datetime] = None
    error_message: Optional[str] = None

    class Config:
        from_attributes = True


class DocumentResponse(BaseModel):
    id: int
    user_id: int
    original_name: str
    display_name: str
    file_type: str
    mime_type: str
    size_bytes: int
    content_hash: str
    page_count: int
    status: str
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    jobs: List[ProcessingJobResponse] = []

    class Config:
        from_attributes = True


class DocumentListItem(BaseModel):
    id: int
    user_id: int
    display_name: str
    file_type: str
    size_bytes: int
    page_count: int
    status: str
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class SemanticSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    selected_document_ids: Optional[List[int]] = None
    top_k: int = Field(8, ge=1, le=25)
    similarity_threshold: float = Field(0.15, ge=0.0, le=1.0)


class SemanticSearchHit(BaseModel):
    document_id: int
    document_name: str
    chunk_id: str
    page_number: Optional[int] = None
    relevance_score: float
    content: str


class SemanticSearchResponse(BaseModel):
    query: str
    total_hits: int
    reranked: bool
    results: List[SemanticSearchHit] = []


class VectorReconcileResponse(BaseModel):
    scanned_vectors: int
    orphans_removed: int
    orphan_ids: List[str] = []
