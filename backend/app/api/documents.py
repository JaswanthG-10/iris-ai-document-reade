import hashlib
import tempfile
from pathlib import Path as FilePath
from typing import List

import anyio
from fastapi import APIRouter, Depends, File, Path, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import (
    DuplicateException,
    NotFoundException,
    PayloadTooLargeException,
    ValidationException,
)
from app.models.user import User
from app.repositories.document_repository import DocumentRepository
from app.schemas.document import (
    DocumentListItem,
    DocumentResponse,
    SemanticSearchHit,
    SemanticSearchRequest,
    SemanticSearchResponse,
    VectorReconcileResponse,
)
from app.schemas.summary import (
    DocumentSummaryResponse,
    MultiDocSummaryRequest,
    SummaryRequest,
)
from app.services.document_service import DocumentService
from app.services.embedding_service import RerankerService
from app.services.retrieval_service import RetrievalService
from app.services.summarization_service import SummarizationService
from app.services.vector_service import VectorService

router = APIRouter()

ACTIVE_PROCESSING_STATUSES = {"Validating", "Extracting", "Chunking", "Embedding", "Indexing"}
UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MiB


def _create_upload_temp_file() -> tuple[FilePath, object]:
    """Creates a temporary upload file inside UPLOAD_DIR for bounded streaming."""
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.NamedTemporaryFile(
        mode="wb",
        delete=False,
        prefix=".upload_",
        suffix=".tmp",
        dir=str(settings.UPLOAD_DIR),
    )
    return FilePath(tmp.name), tmp


def _write_chunk_and_hash(tmp_file, hasher, chunk: bytes) -> None:
    hasher.update(chunk)
    tmp_file.write(chunk)


def _close_quietly(tmp_file) -> None:
    if tmp_file is not None and not tmp_file.closed:
        tmp_file.close()


def _unlink_quietly(path: FilePath | None) -> None:
    if path is not None:
        path.unlink(missing_ok=True)


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Streams, validates, and processes a document without buffering oversized uploads or blocking the event loop.

    Returns the resulting DocumentResponse with actual processing status (`Ready` or `Failed`).
    """
    max_bytes = DocumentService.max_file_size_bytes()
    filename = file.filename or "unnamed_file"
    content_type = file.content_type or "application/octet-stream"
    hasher = hashlib.sha256()
    total_bytes = 0
    temp_path: FilePath | None = None
    tmp_file = None

    try:
        temp_path, tmp_file = await anyio.to_thread.run_sync(
            _create_upload_temp_file, abandon_on_cancel=False
        )

        while True:
            read_size = min(UPLOAD_CHUNK_SIZE, max_bytes - total_bytes + 1)
            chunk = await file.read(read_size)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > max_bytes:
                raise PayloadTooLargeException(
                    f"File size exceeds the limit of {settings.MAX_FILE_SIZE_MB}MB"
                )
            await anyio.to_thread.run_sync(
                _write_chunk_and_hash, tmp_file, hasher, chunk, abandon_on_cancel=False
            )

        await anyio.to_thread.run_sync(
            _close_quietly, tmp_file, abandon_on_cancel=False
        )
        tmp_file = None

        content_hash = hasher.hexdigest()

        def _persist_and_process():
            db_doc = DocumentService.upload_document_from_path(
                db=db,
                user_id=current_user.id,
                filename=filename,
                content_type=content_type,
                temp_path=temp_path,
                file_size=total_bytes,
                content_hash=content_hash,
            )
            return DocumentService.process_document(db, db_doc.id, current_user.id)

        return await anyio.to_thread.run_sync(
            _persist_and_process, abandon_on_cancel=False
        )
    finally:
        try:
            await file.close()
        finally:
            if tmp_file is not None:
                await anyio.to_thread.run_sync(
                    _close_quietly, tmp_file, abandon_on_cancel=False
                )
            if temp_path is not None:
                await anyio.to_thread.run_sync(
                    _unlink_quietly, temp_path, abandon_on_cancel=False
                )


@router.get("", response_model=List[DocumentListItem])
def list_documents(
    status: str | None = Query(None, description="Filter by processing status"),
    file_type: str | None = Query(None, description="Filter by file type extension"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists all documents owned by the authenticated user."""
    return DocumentRepository.list_all(db, current_user.id, status, file_type)


@router.post("/search", response_model=SemanticSearchResponse)
def semantic_search(
    req: SemanticSearchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Performs semantic vector search across owned Ready documents and returns real similarity scores."""
    validated_doc_ids = None
    if req.selected_document_ids:
        unique_ids = list(dict.fromkeys(req.selected_document_ids))
        if any(did < 1 for did in unique_ids):
            raise ValidationException("Selected document IDs must be positive integers.")
        owned_docs = DocumentRepository.get_by_ids(db, unique_ids, current_user.id)
        if len(owned_docs) != len(unique_ids):
            raise NotFoundException("One or more selected documents were not found or access was denied.")
        validated_doc_ids = unique_ids
    else:
        owned_docs = DocumentRepository.list_all(db, current_user.id, status="Ready")

    doc_names = {d.id: d.display_name for d in owned_docs}
    chunks = RetrievalService.retrieve_context(
        user_id=current_user.id,
        query=req.query.strip(),
        selected_doc_ids=validated_doc_ids,
        top_k=req.top_k,
        similarity_threshold=req.similarity_threshold,
        db=db,
    )

    hits = [
        SemanticSearchHit(
            document_id=c["document_id"],
            document_name=doc_names.get(c["document_id"], f"Document #{c['document_id']}"),
            chunk_id=str(c.get("chunk_id") or c["vector_id"]),
            page_number=c.get("page_number"),
            relevance_score=round(float(c["relevance_score"]), 4),
            content=c["content"],
        )
        for c in chunks
    ]

    return SemanticSearchResponse(
        query=req.query.strip(),
        total_hits=len(hits),
        reranked=RerankerService.is_enabled(),
        results=hits,
    )


@router.post("/reconcile-vectors", response_model=VectorReconcileResponse)
def reconcile_user_vectors(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Scans and removes orphaned ChromaDB vectors belonging to the authenticated user."""
    return VectorService.reconcile_orphans(db, user_id=current_user.id)


@router.post("/summarize", response_model=DocumentSummaryResponse)
def summarize_documents(
    req: MultiDocSummaryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generates a hierarchical map-reduce summary across selected (or all Ready) user documents."""
    return SummarizationService.summarize_documents(
        db=db,
        user_id=current_user.id,
        document_ids=req.document_ids,
        style=req.style,
        batch_chars=req.batch_chars,
    )


@router.get("/{doc_id}", response_model=DocumentResponse)
def get_document(
    doc_id: int = Path(..., ge=1, description="Document ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves detailed metadata and processing job histories for a specific document."""
    doc = DocumentRepository.get_by_id(db, doc_id, current_user.id)
    if not doc:
        raise NotFoundException("Document not found or access denied")
    return doc


@router.post("/{doc_id}/summarize", response_model=DocumentSummaryResponse)
def summarize_single_document(
    req: SummaryRequest,
    doc_id: int = Path(..., ge=1, description="Document ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generates a hierarchical map-reduce summary covering the entire specified document."""
    return SummarizationService.summarize_documents(
        db=db,
        user_id=current_user.id,
        document_ids=[doc_id],
        style=req.style,
        batch_chars=req.batch_chars,
    )


@router.post("/{doc_id}/retry", response_model=DocumentResponse)
def retry_document_processing(
    doc_id: int = Path(..., ge=1, description="Document ID"),
    force: bool = Query(False, description="Force reprocessing even if already Ready"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retries processing for an owned document (prevents duplicate extraction if already Ready)."""
    doc = DocumentRepository.get_by_id(db, doc_id, current_user.id)
    if not doc:
        raise NotFoundException("Document not found or access denied")
    if doc.status in ACTIVE_PROCESSING_STATUSES:
        raise DuplicateException("Document is already currently processing")
    if doc.status == "Ready" and not force:
        return doc
    return DocumentService.process_document(db, doc_id, current_user.id)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: int = Path(..., ge=1, description="Document ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Transactionally purges a document, deleting vectors, DB records, and disk file."""
    DocumentService.delete_document(db, doc_id, current_user.id)
    return
