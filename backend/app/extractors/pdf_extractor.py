import hashlib
import io
import logging
import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import settings
from app.core.exceptions import ProcessingException
from app.extractors.base import BaseExtractor

try:
    import fitz  # PyMuPDF
except Exception:
    fitz = None  # type: ignore

logger = logging.getLogger("documind")


class OCREngine:
    """Detects Tesseract OCR availability and performs image-to-text extraction with caching."""

    @classmethod
    def resolve_tesseract_cmd(cls) -> Optional[str]:
        """Resolves the Tesseract binary path from config, PATH, or standard OS locations."""
        configured = (settings.TESSERACT_CMD or "").strip()
        if configured:
            if Path(configured).is_file():
                return configured
            found = shutil.which(configured)
            if found:
                return found

        on_path = shutil.which("tesseract")
        if on_path:
            return on_path

        standard_paths = [
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
            "/usr/bin/tesseract",
            "/usr/local/bin/tesseract",
            "/opt/homebrew/bin/tesseract",
        ]
        for candidate in standard_paths:
            if Path(candidate).is_file():
                return candidate
        return None

    @classmethod
    def get_status(cls) -> Dict[str, Any]:
        """Checks whether OCR is enabled, Python packages exist, and Tesseract binary runs."""
        if not settings.OCR_ENABLED:
            return {
                "available": False,
                "reason": "OCR is disabled via OCR_ENABLED=false.",
                "version": None,
                "command": None,
            }

        try:
            import pytesseract  # noqa: F401
            from PIL import Image  # noqa: F401
        except ImportError as exc:
            return {
                "available": False,
                "reason": f"Missing Python OCR dependencies (pytesseract/Pillow): {exc}",
                "version": None,
                "command": None,
            }

        cmd = cls.resolve_tesseract_cmd()
        if not cmd:
            return {
                "available": False,
                "reason": (
                    "Tesseract OCR binary was not found on PATH or TESSERACT_CMD. "
                    "Install tesseract-ocr to extract text from scanned PDFs."
                ),
                "version": None,
                "command": None,
            }

        try:
            import pytesseract

            pytesseract.pytesseract.tesseract_cmd = cmd
            version = str(pytesseract.get_tesseract_version())
            return {
                "available": True,
                "reason": None,
                "version": version,
                "command": cmd,
            }
        except Exception as exc:
            return {
                "available": False,
                "reason": f"Tesseract OCR binary failed health check ({cmd}): {exc}",
                "version": None,
                "command": cmd,
            }

    @classmethod
    def ocr_image_bytes(
        cls,
        img_bytes: bytes,
        image_cache: Optional[Dict[str, str]] = None,
        min_dim: Optional[int] = None,
    ) -> str:
        """Runs Tesseract OCR on raw image bytes, deduplicating repeated images via SHA-256."""
        if not img_bytes:
            return ""

        img_hash = hashlib.sha256(img_bytes).hexdigest()
        if image_cache is not None and img_hash in image_cache:
            return image_cache[img_hash]

        try:
            import pytesseract
            from PIL import Image

            cmd = cls.resolve_tesseract_cmd()
            if cmd:
                pytesseract.pytesseract.tesseract_cmd = cmd

            with Image.open(io.BytesIO(img_bytes)) as img:
                width, height = img.size
                if min_dim is not None and (width < min_dim or height < min_dim):
                    if image_cache is not None:
                        image_cache[img_hash] = ""
                    return ""

                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")

                text = pytesseract.image_to_string(
                    img, timeout=settings.OCR_TIMEOUT_SECONDS
                )
        except Exception as exc:
            logger.warning(f"OCR execution failed on image {img_hash[:10]}: {exc}")
            text = ""

        cleaned = BaseExtractor.normalize_text(text)
        if image_cache is not None:
            image_cache[img_hash] = cleaned
        return cleaned


class PDFExtractor(BaseExtractor):
    """PDF extraction engine supporting text, scanned, image-only, and mixed PDFs."""

    @staticmethod
    def _merge_text_and_ocr(native_text: str, ocr_segments: List[str]) -> tuple[str, str]:
        """Merges native PDF text and OCR segments while removing exact duplicate lines."""
        non_empty_ocr = [seg for seg in ocr_segments if seg and seg.strip()]
        if not native_text and not non_empty_ocr:
            return "", "empty"
        if not native_text:
            return BaseExtractor.normalize_text("\n".join(non_empty_ocr)), "ocr"
        if not non_empty_ocr:
            return native_text, "text"

        native_lower = native_text.lower()
        novel_segments: List[str] = []
        for seg in non_empty_ocr:
            # Skip OCR segments already captured verbatim in the PDF text layer
            if seg.lower() in native_lower:
                continue
            novel_segments.append(seg)

        if not novel_segments:
            return native_text, "text"

        combined = f"{native_text}\n" + "\n".join(novel_segments)
        return BaseExtractor.normalize_text(combined), "mixed"

    def extract(self, file_path: str) -> List[Dict[str, Any]]:
        """Extracts page-mapped text from a PDF, using OCR for scanned and mixed pages."""
        path = Path(file_path)
        if not path.is_file():
            raise ProcessingException(f"PDF file not found on disk: '{file_path}'")

        file_size = path.stat().st_size
        if file_size == 0:
            raise ProcessingException("The uploaded PDF file is empty.")

        max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
        if file_size > max_bytes:
            raise ProcessingException(
                f"PDF size exceeds maximum limit of {settings.MAX_FILE_SIZE_MB}MB."
            )

        if fitz is not None:
            return self._extract_with_pymupdf(str(path))
        return self._extract_with_pypdf(str(path))

    def _extract_with_pymupdf(self, file_path: str) -> List[Dict[str, Any]]:
        doc = None
        try:
            doc = fitz.open(file_path)
            if doc.is_encrypted:
                raise ProcessingException("Password-protected PDFs are not supported.")

            total_pages = len(doc)
            if total_pages == 0:
                raise ProcessingException("The uploaded PDF contains no pages.")
            if total_pages > settings.MAX_PDF_PAGES:
                raise ProcessingException(
                    f"PDF has {total_pages} pages, exceeding the configured limit of {settings.MAX_PDF_PAGES} pages."
                )

            results: List[Dict[str, Any]] = []
            image_cache: Dict[str, str] = {}
            pages_needing_ocr: List[int] = []
            ocr_status_cache: Optional[Dict[str, Any]] = None

            for page_idx in range(total_pages):
                page_num = page_idx + 1
                page = doc[page_idx]
                native_text = self.normalize_text(page.get_text() or "")
                images_info = page.get_images(full=True) or []
                has_images = len(images_info) > 0
                needs_full_ocr = len(native_text) < settings.OCR_MIN_TEXT_CHARS and has_images

                ocr_segments: List[str] = []
                if needs_full_ocr or (has_images and settings.OCR_MIXED_PAGES):
                    if ocr_status_cache is None:
                        ocr_status_cache = OCREngine.get_status()

                    if not ocr_status_cache["available"]:
                        if needs_full_ocr:
                            pages_needing_ocr.append(page_num)
                        else:
                            logger.warning(
                                f"Page {page_num} contains embedded images, but OCR is unavailable: {ocr_status_cache['reason']}"
                            )
                    else:
                        if needs_full_ocr:
                            pix = page.get_pixmap(dpi=settings.OCR_DPI)
                            ocr_text = OCREngine.ocr_image_bytes(
                                pix.tobytes("png"), image_cache=image_cache, min_dim=None
                            )
                            if ocr_text:
                                ocr_segments.append(ocr_text)
                        else:
                            # Mixed page: OCR only meaningful embedded images, skipping tiny icons
                            seen_xrefs = set()
                            for img_tuple in images_info:
                                xref = img_tuple[0]
                                if xref in seen_xrefs:
                                    continue
                                seen_xrefs.add(xref)
                                extracted_img = doc.extract_image(xref)
                                if extracted_img and extracted_img.get("image"):
                                    ocr_text = OCREngine.ocr_image_bytes(
                                        extracted_img["image"],
                                        image_cache=image_cache,
                                        min_dim=settings.OCR_MIN_IMAGE_DIM,
                                    )
                                    if ocr_text:
                                        ocr_segments.append(ocr_text)

                merged_text, source = self._merge_text_and_ocr(native_text, ocr_segments)
                if not merged_text:
                    continue

                results.append(
                    {
                        "text": merged_text,
                        "page_number": page_num,
                        "section_title": None,
                        "extraction_source": source,
                    }
                )

            if pages_needing_ocr:
                reason = (ocr_status_cache or {}).get("reason") or "Tesseract OCR unavailable."
                raise ProcessingException(
                    f"OCR is required for scanned/image-only PDF page(s) {pages_needing_ocr}, but OCR is unavailable: {reason}"
                )

            if not results:
                raise ProcessingException(
                    "No extractable text was found in the PDF. The document appears to be empty or contains no readable text."
                )

            return results
        except ProcessingException:
            raise
        except Exception as exc:
            msg = str(exc).lower()
            if "password" in msg or "encrypted" in msg:
                raise ProcessingException("Password-protected PDFs are not supported.")
            raise ProcessingException(f"Failed parsing PDF file: {exc}")
        finally:
            if doc is not None:
                try:
                    doc.close()
                except Exception:
                    pass

    def _extract_with_pypdf(self, file_path: str) -> List[Dict[str, Any]]:
        try:
            reader = PdfReader(file_path, strict=False)
            if reader.is_encrypted:
                raise ProcessingException("Password-protected PDFs are not supported.")

            total_pages = len(reader.pages)
            if total_pages == 0:
                raise ProcessingException("The uploaded PDF contains no pages.")
            if total_pages > settings.MAX_PDF_PAGES:
                raise ProcessingException(
                    f"PDF has {total_pages} pages, exceeding the configured limit of {settings.MAX_PDF_PAGES} pages."
                )

            results: List[Dict[str, Any]] = []
            image_cache: Dict[str, str] = {}
            pages_needing_ocr: List[int] = []
            ocr_status_cache: Optional[Dict[str, Any]] = None

            for page_idx, page in enumerate(reader.pages):
                page_num = page_idx + 1
                native_text = self.normalize_text(page.extract_text() or "")

                try:
                    page_images = list(page.images)
                except Exception:
                    page_images = []

                has_images = len(page_images) > 0
                needs_full_ocr = len(native_text) < settings.OCR_MIN_TEXT_CHARS and has_images

                ocr_segments: List[str] = []
                if needs_full_ocr or (has_images and settings.OCR_MIXED_PAGES):
                    if ocr_status_cache is None:
                        ocr_status_cache = OCREngine.get_status()

                    if not ocr_status_cache["available"]:
                        if needs_full_ocr:
                            pages_needing_ocr.append(page_num)
                        else:
                            logger.warning(
                                f"Page {page_num} contains embedded images, but OCR is unavailable: {ocr_status_cache['reason']}"
                            )
                    else:
                        min_dim = None if needs_full_ocr else settings.OCR_MIN_IMAGE_DIM
                        for img_file in page_images:
                            img_bytes = getattr(img_file, "data", None)
                            if not img_bytes:
                                continue
                            ocr_text = OCREngine.ocr_image_bytes(
                                img_bytes, image_cache=image_cache, min_dim=min_dim
                            )
                            if ocr_text:
                                ocr_segments.append(ocr_text)

                merged_text, source = self._merge_text_and_ocr(native_text, ocr_segments)
                if not merged_text:
                    continue

                results.append(
                    {
                        "text": merged_text,
                        "page_number": page_num,
                        "section_title": None,
                        "extraction_source": source,
                    }
                )

            if pages_needing_ocr:
                reason = (ocr_status_cache or {}).get("reason") or "Tesseract OCR unavailable."
                raise ProcessingException(
                    f"OCR is required for scanned/image-only PDF page(s) {pages_needing_ocr}, but OCR is unavailable: {reason}"
                )

            if not results:
                raise ProcessingException(
                    "No extractable text was found in the PDF. The document appears to be empty or contains no readable text."
                )

            return results
        except ProcessingException:
            raise
        except PdfReadError as exc:
            raise ProcessingException(f"Corrupted or invalid PDF file: {exc}")
        except Exception as exc:
            msg = str(exc).lower()
            if "password" in msg or "encrypted" in msg:
                raise ProcessingException("Password-protected PDFs are not supported.")
            raise ProcessingException(f"Failed parsing PDF file: {exc}")
