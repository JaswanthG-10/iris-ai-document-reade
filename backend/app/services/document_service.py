import hashlib
import io
import logging
import os
import uuid
from pathlib import Path
from fastapi import UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import settings
from app.core.exceptions import (
    DuplicateException,
    NotFoundException,
    PayloadTooLargeException,
    ProcessingException,
    ValidationException,
)
from app.models.document import Document, DocumentChunk
from app.repositories.document_repository import DocumentRepository
from app.services.chunking_service import ChunkingService
from app.services.embedding_service import EmbeddingService
from app.services.extraction_service import ExtractionService
from app.services.vector_service import VectorService

logger = logging.getLogger("documind")


def _try_import_fitz():
    try:
        import fitz  # type: ignore
        return fitz
    except Exception:
        return None


class DocumentService:
    """Service orchestrating document upload validation, storage, processing, and deletion."""

    SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt"}
    SUPPORTED_MIME_TYPES = {
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "text/plain",
    }

    @classmethod
    def max_file_size_bytes(cls) -> int:
        return settings.MAX_FILE_SIZE_MB * 1024 * 1024

    @classmethod
    def validate_file_metadata(cls, filename: str, content_type: str, file_size: int):
        """Validates file extensions, size limits, and basic MIME types."""
        if file_size == 0:
            raise ValidationException("The uploaded file is empty")
        max_bytes = cls.max_file_size_bytes()
        if file_size > max_bytes:
            raise PayloadTooLargeException(
                f"File size exceeds the limit of {settings.MAX_FILE_SIZE_MB}MB"
            )

        ext = Path(filename).suffix.lower()
        if ext not in cls.SUPPORTED_EXTENSIONS:
            raise ValidationException(
                f"Unsupported file extension '{ext}'. Allowed: {', '.join(sorted(cls.SUPPORTED_EXTENSIONS))}"
            )

        if (
            content_type not in cls.SUPPORTED_MIME_TYPES
            and content_type != "application/octet-stream"
        ):
            raise ValidationException(f"Unsupported MIME type '{content_type}'")

    @classmethod
    def _validate_pdf_document(cls, doc_source, ext: str, is_path: bool = False):
        """Validates PDF readability, encryption status, and page count limits."""
        if ext != ".pdf":
            return

        fitz_mod = _try_import_fitz()
        if fitz_mod is not None:
            doc = None
            try:
                if is_path:
                    doc = fitz_mod.open(str(doc_source))
                else:
                    doc = fitz_mod.open(stream=doc_source, filetype="pdf")
                if doc.is_encrypted:
                    raise ValidationException("Password-protected PDFs are not supported")
                if len(doc) == 0:
                    raise ValidationException("The uploaded PDF contains no pages")
                if len(doc) > settings.MAX_PDF_PAGES:
                    raise ValidationException(
                        f"PDF exceeds maximum supported page count of {settings.MAX_PDF_PAGES}"
                    )
                return
            except ValidationException:
                raise
            except Exception as e:
                msg = str(e).lower()
                if "password" in msg or "encrypted" in msg:
                    raise ValidationException("Password-protected PDFs are not supported")
                logger.warning("PDF validation failed via PyMuPDF: %s", type(e).__name__)
                raise ValidationException("Corrupted or invalid PDF format")
            finally:
                if doc is not None:
                    try:
                        doc.close()
                    except Exception:
                        pass

        # Pure-Python fallback via pypdf when PyMuPDF native library is unavailable
        try:
            reader_input = str(doc_source) if is_path else io.BytesIO(doc_source)
            reader = PdfReader(reader_input, strict=False)
            if reader.is_encrypted:
                raise ValidationException("Password-protected PDFs are not supported")
            num_pages = len(reader.pages)
            if num_pages == 0:
                raise ValidationException("The uploaded PDF contains no pages")
            if num_pages > settings.MAX_PDF_PAGES:
                raise ValidationException(
                    f"PDF exceeds maximum supported page count of {settings.MAX_PDF_PAGES}"
                )
        except ValidationException:
            raise
        except PdfReadError as e:
            logger.warning("PDF validation failed via pypdf: %s", type(e).__name__)
            raise ValidationException("The uploaded PDF file appears to be corrupted")
        except Exception as e:
            msg = str(e).lower()
            if "password" in msg or "encrypted" in msg:
                raise ValidationException("Password-protected PDFs are not supported")
            logger.warning("PDF validation failed via pypdf: %s", type(e).__name__)
            raise ValidationException("Corrupted or invalid PDF format")

    @classmethod
    def check_pdf_encrypted(cls, file_bytes: bytes, ext: str):
        """Validates PDF readability, encryption status, and page count limits from bytes."""
        cls._validate_pdf_document(file_bytes, ext, is_path=False)

    @classmethod
    def check_pdf_encrypted_path(cls, file_path: Path, ext: str):
        """Validates PDF readability, encryption status, and page count limits from a file path."""
        cls._validate_pdf_document(file_path, ext, is_path=True)

    @classmethod
    def compute_sha256(cls, file_bytes: bytes) -> str:
        """Computes SHA-256 hash to identify duplicate uploads."""
        sha256_hash = hashlib.sha256()
        sha256_hash.update(file_bytes)
        return sha256_hash.hexdigest()

    @classmethod
    def _create_document_record(
        cls,
        db: Session,
        user_id: int,
        filename: str,
        content_type: str,
        ext: str,
        file_size: int,
        content_hash: str,
        storage_path: Path,
    ) -> Document:
        """Persists a Document row and initial Upload job, removing storage_path on failure."""
        try:
            display_name = os.path.basename(filename)
            db_doc = DocumentRepository.create(
                db=db,
                user_id=user_id,
                original_name=filename,
                display_name=display_name,
                file_type=ext[1:],
                mime_type=content_type,
                size_bytes=file_size,
                content_hash=content_hash,
                storage_path=str(storage_path),
                commit=False,
            )
            DocumentRepository.create_processing_job(
                db, db_doc.id, "Upload", "Completed", commit=False
            )
            db.commit()
            db.refresh(db_doc)
            return db_doc
        except IntegrityError:
            db.rollback()
            if storage_path.exists():
                storage_path.unlink(missing_ok=True)
            existing = DocumentRepository.get_by_hash(db, user_id, content_hash)
            existing_name = existing.display_name if existing else os.path.basename(filename)
            raise DuplicateException(
                f"A duplicate document named '{existing_name}' has already been uploaded."
            )
        except Exception:
            db.rollback()
            if storage_path.exists():
                storage_path.unlink(missing_ok=True)
            raise

    @classmethod
    def upload_document_from_path(
        cls,
        db: Session,
        user_id: int,
        filename: str,
        content_type: str,
        temp_path: Path,
        file_size: int,
        content_hash: str,
    ) -> Document:
        """Validates a streamed temp file, moves it into storage, and creates DB records."""
        safe_filename = filename or "unnamed_file"
        safe_content_type = content_type or "application/octet-stream"
        ext = Path(safe_filename).suffix.lower()

        cls.validate_file_metadata(safe_filename, safe_content_type, file_size)
        cls.check_pdf_encrypted_path(temp_path, ext)

        duplicate = DocumentRepository.get_by_hash(db, user_id, content_hash)
        if duplicate:
            raise DuplicateException(
                f"A duplicate document named '{duplicate.display_name}' has already been uploaded."
            )

        settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        unique_disk_name = f"{uuid.uuid4()}{ext}"
        storage_path = settings.UPLOAD_DIR / unique_disk_name

        try:
            os.replace(temp_path, storage_path)
        except OSError as e:
            logger.error("Failed to move uploaded file into storage: %s", type(e).__name__)
            raise ValidationException("Failed to write file to local storage.")

        return cls._create_document_record(
            db=db,
            user_id=user_id,
            filename=safe_filename,
            content_type=safe_content_type,
            ext=ext,
            file_size=file_size,
            content_hash=content_hash,
            storage_path=storage_path,
        )

    @classmethod
    def upload_document(
        cls, db: Session, user_id: int, file: UploadFile, file_bytes: bytes
    ) -> Document:
        """Validates, stores on disk, and creates transactional DB records for an uploaded document."""
        filename = file.filename or "unnamed_file"
        content_type = file.content_type or "application/octet-stream"
        file_size = len(file_bytes)
        ext = Path(filename).suffix.lower()

        cls.validate_file_metadata(filename, content_type, file_size)
        cls.check_pdf_encrypted(file_bytes, ext)

        content_hash = cls.compute_sha256(file_bytes)
        duplicate = DocumentRepository.get_by_hash(db, user_id, content_hash)
        if duplicate:
            raise DuplicateException(
                f"A duplicate document named '{duplicate.display_name}' has already been uploaded."
            )

        settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        unique_disk_name = f"{uuid.uuid4()}{ext}"
        storage_path = settings.UPLOAD_DIR / unique_disk_name

        try:
            with open(storage_path, "wb") as f:
                f.write(file_bytes)
        except OSError as e:
            logger.error("Failed to write uploaded file to local storage: %s", type(e).__name__)
            raise ValidationException("Failed to write file to local storage.")

        return cls._create_document_record(
            db=db,
            user_id=user_id,
            filename=filename,
            content_type=content_type,
            ext=ext,
            file_size=file_size,
            content_hash=content_hash,
            storage_path=storage_path,
        )

    @classmethod
    def process_document(cls, db: Session, doc_id: int, user_id: int) -> Document:
        """Runs extraction, chunking, embedding, indexing, and completion stages safely."""
        doc = DocumentRepository.get_by_id(db, doc_id, user_id)
        if not doc:
            raise NotFoundException("Document not found or access denied")

        # Clean up any prior chunks or vectors before (re-)processing to prevent duplicates
        try:
            DocumentRepository.delete_chunks_by_document(db, doc.id, user_id)
        except Exception:
            db.rollback()
        try:
            VectorService.delete_document_vectors(user_id, doc.id)
        except Exception as cleanup_err:
            logger.warning(f"Pre-processing vector cleanup warning for doc {doc.id}: {cleanup_err}")

        current_job_id: int | None = None
        vectors_upserted = False

        try:
            # 1. EXTRACTION STAGE
            logger.info(f"Starting extraction for document {doc.id} ({doc.display_name})...")
            job = DocumentRepository.create_processing_job(db, doc.id, "Extraction", "In Progress")
            current_job_id = job.id
            DocumentRepository.update_status(db, doc.id, "Extracting", error_message=None, user_id=user_id)

            pages = ExtractionService.extract_text(doc.storage_path, doc.file_type)
            page_count = len(pages)
            DocumentRepository.update_processing_job(db, current_job_id, "Completed")
            current_job_id = None

            # 2. CHUNKING STAGE
            logger.info(
                f"Starting chunking for document {doc.id} ({doc.display_name}) with {page_count} pages..."
            )
            job = DocumentRepository.create_processing_job(db, doc.id, "Chunking", "In Progress")
            current_job_id = job.id
            DocumentRepository.update_status(db, doc.id, "Chunking", user_id=user_id)

            chunks_records = ChunkingService.chunk_document(pages, doc.id, user_id)
            if not chunks_records:
                raise ProcessingException("Document produced zero indexable text chunks.")
            DocumentRepository.update_processing_job(db, current_job_id, "Completed")
            current_job_id = None

            # 3. EMBEDDING STAGE
            logger.info(
                f"Starting embeddings for document {doc.id} ({doc.display_name}) with {len(chunks_records)} chunks..."
            )
            job = DocumentRepository.create_processing_job(db, doc.id, "Embedding", "In Progress")
            current_job_id = job.id
            DocumentRepository.update_status(db, doc.id, "Embedding", user_id=user_id)

            chunk_texts = [c["content"] for c in chunks_records]
            embeddings = EmbeddingService.embed_batch(chunk_texts)
            if len(embeddings) != len(chunks_records):
                raise ProcessingException(
                    f"Embedding count mismatch: expected {len(chunks_records)}, got {len(embeddings)}."
                )
            DocumentRepository.update_processing_job(db, current_job_id, "Completed")
            current_job_id = None

            # 4. INDEXING STAGE (Vector DB + SQL Chunks transaction)
            logger.info(f"Starting indexing for document {doc.id} ({doc.display_name})...")
            job = DocumentRepository.create_processing_job(db, doc.id, "Indexing", "In Progress")
            current_job_id = job.id
            DocumentRepository.update_status(db, doc.id, "Indexing", user_id=user_id)

            VectorService.upsert_chunks(
                user_id=user_id,
                document_id=doc.id,
                chunks=chunks_records,
                embeddings=embeddings,
            )
            vectors_upserted = True

            for record in chunks_records:
                db_chunk = DocumentChunk(
                    document_id=record["document_id"],
                    user_id=record["user_id"],
                    chunk_index=record["chunk_index"],
                    page_number=record["page_number"],
                    section_title=record["section_title"],
                    content=record["content"],
                    token_count=record["token_count"],
                    embedding_model=record["embedding_model"],
                    vector_id=record["vector_id"],
                )
                db.add(db_chunk)
            db.commit()

            DocumentRepository.update_processing_job(db, current_job_id, "Completed")
            current_job_id = None

            # 5. COMPLETION STAGE
            DocumentRepository.create_processing_job(db, doc.id, "Completion", "Completed")
            DocumentRepository.update_status(
                db, doc.id, "Ready", error_message=None, page_count=page_count, user_id=user_id
            )
            logger.info(f"Pipeline completed successfully for document {doc.id}.")

        except Exception as e:
            err_msg = str(e) or "Document processing failed."
            logger.error(
                f"Processing pipeline failed for document {doc_id}: {err_msg}",
                exc_info=True,
            )
            db.rollback()

            # Rollback partial vectors & SQL chunks if indexing failed partway
            if vectors_upserted:
                try:
                    VectorService.delete_document_vectors(user_id, doc_id)
                except Exception as vec_cleanup_err:
                    logger.error(f"Failed vector rollback for doc {doc_id}: {vec_cleanup_err}")
            try:
                DocumentRepository.delete_chunks_by_document(db, doc_id, user_id)
            except Exception:
                db.rollback()

            if current_job_id is not None:
                DocumentRepository.update_processing_job(
                    db, current_job_id, "Failed", error_message=err_msg
                )
            DocumentRepository.fail_in_progress_jobs(db, doc_id, err_msg)
            DocumentRepository.update_status(
                db, doc_id, "Failed", error_message=err_msg, user_id=user_id
            )

        updated_doc = DocumentRepository.get_by_id(db, doc_id, user_id)
        if not updated_doc:
            raise NotFoundException("Document not found or access denied")
        return updated_doc

    @classmethod
    def delete_document(cls, db: Session, doc_id: int, user_id: int) -> bool:
        """Purges a document's vectors, disk file, and database records safely."""
        doc = DocumentRepository.get_by_id(db, doc_id, user_id)
        if not doc:
            raise NotFoundException("Document not found or access denied")

        # Purge vector embeddings from ChromaDB first; fail loudly if vector store errors
        VectorService.delete_document_vectors(user_id, doc_id)

        file_path = Path(doc.storage_path)
        try:
            if file_path.exists():
                file_path.unlink()
        except OSError as e:
            logger.error(f"Failed deleting local disk file: {str(e)}")

        return DocumentRepository.delete(db, doc_id, user_id)
