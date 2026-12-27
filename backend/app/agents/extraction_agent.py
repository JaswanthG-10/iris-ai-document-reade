from __future__ import annotations

import logging
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import List, Tuple

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.models.document import Document, DocumentChunk
from app.repositories.document_repository import DocumentRepository
from app.schemas.agent_schemas import AgentResponse, DocumentContext
from app.schemas.workflow_schemas import WorkflowState
from app.services.extraction_service import ExtractionService

logger = logging.getLogger("documind")

HEADING_RE = re.compile(r"^(#{1,4}\s+.+|\d+(?:\.\d+)*\s+[A-Z][^\n]{2,80}|[A-Z][A-Z0-9\s\-:&]{4,60})$")
TABLE_LINE_RE = re.compile(r"(\|.+\|.+\||\t.+\t|\s{2,}\d+(?:[.,]\d+)?\s{2,}\d+)")


def _detect_headings_and_tables(text: str) -> Tuple[List[str], int]:
    headings: List[str] = []
    table_lines = 0
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if len(headings) < 12 and HEADING_RE.match(line):
            headings.append(line[:100])
        if TABLE_LINE_RE.search(line):
            table_lines += 1
    return headings, table_lines


class DocumentExtractionAgent(BaseAgent):
    """Extracts document metadata, structure, page counts, and flags scanned/empty files."""

    name = "extraction"
    label = "Extracting documents"
    default_timeout_seconds = 60.0
    max_retries = 0

    def _inspect_single_document(
        self,
        doc: Document,
        chunks: List[DocumentChunk],
    ) -> DocumentContext:
        ctx = DocumentContext(
            document_id=doc.id,
            display_name=doc.display_name,
            file_type=doc.file_type,
            size_bytes=doc.size_bytes,
            page_count=doc.page_count or 0,
            status=doc.status,
            storage_path=doc.storage_path,
            chunk_count=len(chunks),
        )

        # Reuse existing indexed chunks whenever available (fast path, avoids redundant disk parsing)
        if chunks:
            total_chars = 0
            headings: List[str] = []
            table_lines = 0
            max_page = ctx.page_count
            for ch in chunks:
                text = ch.content or ""
                total_chars += len(text)
                if ch.page_number and ch.page_number > max_page:
                    max_page = ch.page_number
                if ch.section_title and ch.section_title not in headings and len(headings) < 12:
                    headings.append(ch.section_title[:100])
                h, t = _detect_headings_and_tables(text)
                for item in h:
                    if item not in headings and len(headings) < 12:
                        headings.append(item)
                table_lines += t
            ctx.total_chars = total_chars
            ctx.page_count = max_page or 1
            ctx.headings = headings
            ctx.table_count_estimate = table_lines
            ctx.extraction_source = "indexed"
            return ctx

        # If document is not yet indexed or previously failed OCR, inspect file on disk
        if not doc.storage_path or not Path(doc.storage_path).is_file():
            ctx.extraction_error = "Document file is missing from storage."
            if doc.error_message and "ocr" in doc.error_message.lower():
                ctx.needs_ocr = True
                ctx.ocr_warnings.append(doc.error_message)
            return ctx

        try:
            pages = ExtractionService.extract_text(doc.storage_path, doc.file_type)
            total_chars = 0
            headings: List[str] = []
            table_lines = 0
            sources = set()
            for page in pages:
                text = page.get("text") or ""
                total_chars += len(text)
                sources.add(page.get("extraction_source") or "text")
                h, t = _detect_headings_and_tables(text)
                for item in h:
                    if item not in headings and len(headings) < 12:
                        headings.append(item)
                table_lines += t
            ctx.page_count = max(ctx.page_count, len(pages))
            ctx.total_chars = total_chars
            ctx.headings = headings
            ctx.table_count_estimate = table_lines
            ctx.extraction_source = "mixed" if len(sources) > 1 else (next(iter(sources)) if sources else "text")
            if total_chars == 0:
                ctx.extraction_error = "Document contains no extractable text."
        except Exception as exc:
            err_msg = str(exc)
            ctx.extraction_error = err_msg
            lower = err_msg.lower()
            if "ocr" in lower or "scanned" in lower or "image-only" in lower:
                ctx.needs_ocr = True
                # Parse bracketed page list if present, e.g. "page(s) [1, 2]"
                match = re.search(r"\[([0-9,\s]+)\]", err_msg)
                if match:
                    ctx.ocr_pages = [
                        int(p.strip()) for p in match.group(1).split(",") if p.strip().isdigit()
                    ]
                ctx.ocr_warnings.append(err_msg)

        return ctx

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        if state.selected_document_ids:
            docs = DocumentRepository.get_by_ids(db, state.selected_document_ids, state.user_id)
        else:
            docs = DocumentRepository.list_all(db, state.user_id)

        if not docs:
            return AgentResponse(
                agent=self.name,
                status="completed",
                summary="No uploaded documents found in this workspace.",
                data={"document_count": 0, "needs_ocr_doc_ids": []},
                warnings=["No documents available for extraction."],
            )

        doc_ids = [d.id for d in docs]
        all_chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.user_id == state.user_id,
                DocumentChunk.document_id.in_(doc_ids),
            )
            .order_by(DocumentChunk.document_id.asc(), DocumentChunk.chunk_index.asc())
            .all()
        )
        chunks_by_doc: dict[int, List[DocumentChunk]] = {d.id: [] for d in docs}
        for ch in all_chunks:
            chunks_by_doc.setdefault(ch.document_id, []).append(ch)

        # Parallel extraction across documents when multiple files exist
        if len(docs) > 1:
            max_workers = min(4, len(docs))
            with ThreadPoolExecutor(max_workers=max_workers) as pool:
                contexts = list(
                    pool.map(lambda d: self._inspect_single_document(d, chunks_by_doc.get(d.id, [])), docs)
                )
        else:
            contexts = [self._inspect_single_document(docs[0], chunks_by_doc.get(docs[0].id, []))]

        # Preserve deterministic ordering
        contexts.sort(key=lambda c: c.document_id)
        state.documents = contexts
        state.selected_document_ids = [c.document_id for c in contexts]

        warnings: List[str] = []
        needs_ocr_ids = [c.document_id for c in contexts if c.needs_ocr]
        for c in contexts:
            if c.extraction_error and not c.needs_ocr:
                warnings.append(f"{c.display_name}: {c.extraction_error}")

        total_pages = sum(c.page_count for c in contexts)
        total_tables = sum(c.table_count_estimate for c in contexts)
        summary = (
            f"Prepared {len(contexts)} document(s) ({total_pages} page(s))"
            + (f"; {len(needs_ocr_ids)} require OCR." if needs_ocr_ids else ".")
        )
        if total_tables > 0:
            summary += f" Detected {total_tables} table-like line(s)."

        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=summary,
            data={
                "document_count": len(contexts),
                "total_pages": total_pages,
                "needs_ocr_doc_ids": needs_ocr_ids,
                "table_like_lines": total_tables,
            },
            warnings=warnings,
        )
