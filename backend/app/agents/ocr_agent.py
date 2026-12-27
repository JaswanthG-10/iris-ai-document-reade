from __future__ import annotations

import logging
from pathlib import Path
from typing import List

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.extractors.pdf_extractor import OCREngine, PDFExtractor
from app.schemas.agent_schemas import AgentResponse, RetrievedEvidence
from app.schemas.workflow_schemas import WorkflowState

logger = logging.getLogger("documind")


class OCRAgent(BaseAgent):
    """Runs Tesseract OCR strictly on documents/pages flagged as scanned or image-based."""

    name = "ocr"
    label = "Processing OCR"
    default_timeout_seconds = 90.0
    max_retries = 0

    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        targets = [doc for doc in state.documents if doc.needs_ocr]
        if not targets:
            return AgentResponse(
                agent=self.name,
                status="skipped",
                summary="OCR skipped: all selected documents already contain extractable text.",
                data={"processed_documents": 0, "skipped_reason": "no_scanned_pages"},
            )

        ocr_status = OCREngine.get_status()
        if not ocr_status.get("available"):
            reason = ocr_status.get("reason") or "Tesseract OCR binary is unavailable."
            warnings = []
            for doc in targets:
                doc.ocr_warnings.append(reason)
                warnings.append(f"{doc.display_name}: {reason}")
            state.extraction_notes.append(f"OCR unavailable: {reason}")
            return AgentResponse(
                agent=self.name,
                status="completed",
                summary=f"OCR unavailable for {len(targets)} scanned document(s).",
                data={"processed_documents": 0, "ocr_available": False, "reason": reason},
                warnings=warnings,
            )

        extractor = PDFExtractor()
        processed_count = 0
        warnings: List[str] = []
        added_evidence = 0

        for doc in targets:
            if not doc.storage_path or not Path(doc.storage_path).is_file():
                warnings.append(f"{doc.display_name}: source file not found for OCR.")
                continue
            try:
                pages = extractor.extract(doc.storage_path)
                doc.ocr_completed = True
                doc.needs_ocr = False
                doc.extraction_error = None
                doc.extraction_source = "ocr"
                doc.page_count = max(doc.page_count, len(pages))
                doc.total_chars = sum(len(p.get("text") or "") for p in pages)
                processed_count += 1

                # Make OCR text immediately available as evidence if no indexed chunks exist
                for page in pages:
                    text = (page.get("text") or "").strip()
                    if not text:
                        continue
                    page_num = int(page.get("page_number") or 1)
                    if len(text) < 40:
                        doc.ocr_warnings.append(
                            f"Page {page_num} produced very little OCR text ({len(text)} chars); verify scan quality."
                        )
                    state.evidence.append(
                        RetrievedEvidence(
                            evidence_id=f"ocr-{doc.document_id}-p{page_num}",
                            document_id=doc.document_id,
                            document_name=doc.display_name,
                            chunk_id=f"ocr-{doc.document_id}-p{page_num}",
                            page_number=page_num,
                            relevance_score=0.75,
                            content=text[:2500],
                        )
                    )
                    added_evidence += 1
            except Exception as exc:
                msg = f"OCR extraction failed for {doc.display_name}: {exc}"
                doc.ocr_warnings.append(msg)
                warnings.append(msg)
                logger.warning(msg)

        summary = (
            f"OCR processed {processed_count}/{len(targets)} document(s), extracting {added_evidence} page segment(s)."
        )
        return AgentResponse(
            agent=self.name,
            status="completed",
            summary=summary,
            data={
                "processed_documents": processed_count,
                "ocr_available": True,
                "ocr_version": ocr_status.get("version"),
                "extracted_segments": added_evidence,
            },
            warnings=warnings,
        )
