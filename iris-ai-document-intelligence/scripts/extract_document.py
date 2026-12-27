#!/usr/bin/env python3
"""Standalone document extractor for PDF, DOCX, and TXT files.

Extracts 1-indexed pages, headings, table-like line estimates, and metadata to JSON.
Uses optional dependencies documented in requirements.txt:
- PDF: pymupdf (fitz) or pure-Python pypdf
- DOCX: python-docx
- OCR (optional, --ocr): pytesseract + pillow + system tesseract binary
- TXT: Python standard library only (UTF-8 with Latin-1 fallback)

Zero hardcoded paths, zero network calls, zero destructive operations.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt"}
HEADING_RE = re.compile(
    r"^(#{1,4}\s+.+|\d+(?:\.\d+)*\s+[A-Z][^\n]{2,80}|[A-Z][A-Z0-9\s\-:&]{4,60})$"
)
TABLE_LINE_RE = re.compile(r"(\s\|\s|\|.+\|.+\||\t|\s{2,}\d+(?:[.,]\d+)?\s{2,}\d+)")


def normalize_text(text: str) -> str:
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in (text or "").splitlines()]
    return "\n".join(line for line in lines if line).strip()


def neutralize_untrusted_text(text: str) -> str:
    return (
        str(text or "")
        .replace("--- END DOCUMENT CHUNK", "--- [ESCAPED] END DOCUMENT CHUNK")
        .replace("--- START DOCUMENT CHUNK", "--- [ESCAPED] START DOCUMENT CHUNK")
        .replace("[/CHUNK]", "[/ESCAPED_CHUNK]")
        .replace("[CHUNK ", "[ESCAPED_CHUNK ")
        .replace("=== USER QUESTION ===", "=== [ESCAPED] USER QUESTION ===")
        .replace("=== SYSTEM ===", "=== [ESCAPED] SYSTEM ===")
    )


def detect_headings_and_tables(text: str) -> Tuple[List[str], int]:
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


def _resolve_tesseract() -> Optional[str]:
    on_path = shutil.which("tesseract")
    if on_path:
        return on_path
    for candidate in (
        "/usr/bin/tesseract",
        "/usr/local/bin/tesseract",
        "/opt/homebrew/bin/tesseract",
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    ):
        if Path(candidate).is_file():
            return candidate
    return None


def _ocr_image_bytes(img_bytes: bytes, timeout_s: int = 30) -> str:
    import io

    import pytesseract
    from PIL import Image

    cmd = _resolve_tesseract()
    if not cmd:
        raise RuntimeError("Tesseract OCR binary not found on PATH.")
    pytesseract.pytesseract.tesseract_cmd = cmd
    with Image.open(io.BytesIO(img_bytes)) as img:
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        return normalize_text(pytesseract.image_to_string(img, timeout=timeout_s))


def extract_txt(path: Path) -> List[Dict[str, Any]]:
    try:
        content = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        content = path.read_text(encoding="latin-1")
    if not content.strip():
        raise ValueError("The plain text file is empty.")

    pages: List[Dict[str, Any]] = []
    segment_size = 2500
    page_num = 1
    for idx in range(0, len(content), segment_size):
        raw_slice = content[idx : idx + segment_size]
        # Detect headings and tables BEFORE normalize_text collapses tabs and spaces
        headings, table_lines = detect_headings_and_tables(raw_slice)
        slice_text = normalize_text(raw_slice)
        if not slice_text:
            continue
        pages.append(
            {
                "page_number": page_num,
                "text": slice_text,
                "section_title": "Plain Text",
                "extraction_source": "text",
                "headings": headings,
                "table_like_lines": table_lines,
            }
        )
        page_num += 1
    return pages


def extract_docx(path: Path) -> List[Dict[str, Any]]:
    try:
        import docx
        from docx.oxml.table import CT_Tbl
        from docx.oxml.text.paragraph import CT_P
        from docx.table import Table
        from docx.text.paragraph import Paragraph
    except ImportError as exc:
        raise RuntimeError("Missing optional dependency 'python-docx'. Install via requirements.txt.") from exc

    doc = docx.Document(str(path))
    pages: List[Dict[str, Any]] = []
    current_section = "General Content"
    accumulated: List[str] = []
    accum_chars = 0
    page_num = 1

    def _flush() -> None:
        nonlocal page_num, accumulated, accum_chars
        if not accumulated:
            return
        raw_block = "\n".join(accumulated)
        # Detect headings and tables BEFORE normalize_text collapses column separators
        headings, table_lines = detect_headings_and_tables(raw_block)
        text = normalize_text(raw_block)
        if current_section and current_section not in headings:
            headings.insert(0, current_section[:100])
        pages.append(
            {
                "page_number": page_num,
                "text": text,
                "section_title": current_section,
                "extraction_source": "text",
                "headings": headings[:12],
                "table_like_lines": table_lines,
            }
        )
        page_num += 1
        accumulated = []
        accum_chars = 0

    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            para = Paragraph(child, doc)
            text = (para.text or "").strip()
            if not text:
                continue
            style_name = para.style.name if para.style else ""
            if style_name.startswith("Heading"):
                _flush()
                current_section = text
            else:
                accumulated.append(text)
                accum_chars += len(text)
                if accum_chars >= 2500:
                    _flush()
        elif isinstance(child, CT_Tbl):
            table = Table(child, doc)
            for row in table.rows:
                cells = [re.sub(r"\s+", " ", cell.text).strip() for cell in row.cells]
                # Collapse adjacent identical text from horizontally merged cells
                deduped: List[str] = []
                for c in cells:
                    if not deduped or c != deduped[-1]:
                        deduped.append(c)
                if any(deduped):
                    row_line = " | ".join(deduped)
                    accumulated.append(row_line)
                    accum_chars += len(row_line)
                    if accum_chars >= 2500:
                        _flush()
    _flush()

    if not pages:
        raise ValueError("No text could be extracted from the DOCX document.")
    return pages


def extract_pdf(
    path: Path,
    *,
    max_pages: int = 500,
    enable_ocr: bool = False,
    ocr_dpi: int = 200,
) -> Tuple[List[Dict[str, Any]], List[int], List[str]]:
    pages: List[Dict[str, Any]] = []
    ocr_pages: List[int] = []
    ocr_warnings: List[str] = []

    fitz_mod = None
    try:
        import pymupdf as fitz_mod  # type: ignore
    except Exception:
        try:
            import fitz as fitz_mod  # type: ignore
        except Exception:
            fitz_mod = None

    if fitz_mod is not None:
        doc = fitz_mod.open(str(path))
        try:
            if doc.is_encrypted:
                raise ValueError("Password-protected PDFs are not supported.")
            if len(doc) == 0:
                raise ValueError("The uploaded PDF contains no pages.")
            if len(doc) > max_pages:
                raise ValueError(f"PDF has {len(doc)} pages, exceeding limit of {max_pages}.")

            for idx in range(len(doc)):
                page_num = idx + 1
                page = doc[idx]
                raw_text = page.get_text() or ""
                headings, table_lines = detect_headings_and_tables(raw_text)
                native_text = normalize_text(raw_text)
                has_images = len(page.get_images(full=True) or []) > 0
                source = "text"
                uncertainty = None

                if len(native_text) < 20 and has_images:
                    if enable_ocr:
                        try:
                            pix = page.get_pixmap(dpi=ocr_dpi)
                            raw_ocr_text = _ocr_image_bytes(pix.tobytes("png"))
                            if raw_ocr_text:
                                headings, table_lines = detect_headings_and_tables(raw_ocr_text)
                                native_text = normalize_text(raw_ocr_text)
                                source = "ocr"
                                if len(native_text) < 40:
                                    uncertainty = f"Low OCR text length ({len(native_text)} chars) on page {page_num}."
                                    ocr_warnings.append(uncertainty)
                        except Exception as exc:
                            ocr_pages.append(page_num)
                            ocr_warnings.append(f"Page {page_num} OCR unavailable/failed: {exc}")
                    else:
                        ocr_pages.append(page_num)
                        ocr_warnings.append(f"Page {page_num} appears scanned; re-run with --ocr.")

                if native_text:
                    entry: Dict[str, Any] = {
                        "page_number": page_num,
                        "text": native_text,
                        "section_title": None,
                        "extraction_source": source,
                        "headings": headings,
                        "table_like_lines": table_lines,
                    }
                    if uncertainty:
                        entry["uncertainty"] = uncertainty
                    pages.append(entry)
            return pages, ocr_pages, ocr_warnings
        finally:
            doc.close()

    # Pure-Python fallback via pypdf
    try:
        from pypdf import PdfReader
    except ImportError as exc:
        raise RuntimeError(
            "Missing optional PDF dependency ('pymupdf' or 'pypdf'). Install via requirements.txt."
        ) from exc

    reader = PdfReader(str(path), strict=False)
    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are not supported.")
    if len(reader.pages) == 0:
        raise ValueError("The uploaded PDF contains no pages.")
    if len(reader.pages) > max_pages:
        raise ValueError(f"PDF has {len(reader.pages)} pages, exceeding limit of {max_pages}.")

    for idx, page in enumerate(reader.pages):
        page_num = idx + 1
        raw_text = page.extract_text() or ""
        headings, table_lines = detect_headings_and_tables(raw_text)
        native_text = normalize_text(raw_text)
        try:
            has_images = len(list(page.images)) > 0
        except Exception:
            has_images = False
        source = "text"
        uncertainty = None

        if len(native_text) < 20 and has_images:
            if enable_ocr:
                ocr_segments: List[str] = []
                for img_file in getattr(page, "images", []):
                    data = getattr(img_file, "data", None)
                    if not data:
                        continue
                    try:
                        seg = _ocr_image_bytes(data)
                        if seg:
                            ocr_segments.append(seg)
                    except Exception as exc:
                        ocr_warnings.append(f"Page {page_num} OCR unavailable/failed: {exc}")
                if ocr_segments:
                    raw_ocr = "\n".join(ocr_segments)
                    headings, table_lines = detect_headings_and_tables(raw_ocr)
                    native_text = normalize_text(raw_ocr)
                    source = "ocr"
                else:
                    ocr_pages.append(page_num)
            else:
                ocr_pages.append(page_num)
                ocr_warnings.append(f"Page {page_num} appears scanned; re-run with --ocr.")

        if native_text:
            entry = {
                "page_number": page_num,
                "text": native_text,
                "section_title": None,
                "extraction_source": source,
                "headings": headings,
                "table_like_lines": table_lines,
            }
            if uncertainty:
                entry["uncertainty"] = uncertainty
            pages.append(entry)
    return pages, ocr_pages, ocr_warnings


def extract_document(
    file_path: str | Path,
    *,
    document_id: int = 1,
    max_size_mb: int = 20,
    max_pages: int = 500,
    enable_ocr: bool = False,
    sanitize: bool = True,
) -> Dict[str, Any]:
    path = Path(file_path).expanduser().resolve()
    if not path.is_file():
        raise FileNotFoundError(f"File not found: {path.name}")

    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported extension '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
        )

    size_bytes = path.stat().st_size
    if size_bytes == 0:
        raise ValueError("The document file is empty.")
    max_bytes = max_size_mb * 1024 * 1024
    if size_bytes > max_bytes:
        raise ValueError(f"File size exceeds limit of {max_size_mb} MB.")

    sha256 = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            sha256.update(block)

    ocr_pages: List[int] = []
    ocr_warnings: List[str] = []
    if ext == ".txt":
        pages = extract_txt(path)
    elif ext == ".docx":
        pages = extract_docx(path)
    else:
        pages, ocr_pages, ocr_warnings = extract_pdf(
            path, max_pages=max_pages, enable_ocr=enable_ocr
        )

    if sanitize:
        for page in pages:
            page["text"] = neutralize_untrusted_text(page["text"])

    all_headings: List[str] = []
    table_lines = 0
    total_chars = 0
    sources = set()
    for p in pages:
        total_chars += len(p["text"])
        table_lines += int(p.get("table_like_lines", 0))
        sources.add(p.get("extraction_source", "text"))
        for h in p.get("headings", []):
            if h not in all_headings and len(all_headings) < 12:
                all_headings.append(h)

    return {
        "document_id": document_id,
        "display_name": path.name,
        "file_type": ext[1:],
        "size_bytes": size_bytes,
        "content_hash": sha256.hexdigest(),
        "page_count": max((p["page_number"] for p in pages), default=0),
        "status": "needs_ocr" if (ocr_pages and not pages) else "extracted",
        "needs_ocr": bool(ocr_pages),
        "ocr_pages": ocr_pages,
        "ocr_warnings": ocr_warnings,
        "extraction_source": "mixed" if len(sources) > 1 else (next(iter(sources)) if sources else "none"),
        "headings": all_headings,
        "table_count_estimate": table_lines,
        "total_chars": total_chars,
        "pages": pages,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Extract structured JSON from PDF, DOCX, or TXT.")
    parser.add_argument("file", help="Path to PDF, DOCX, or TXT document.")
    parser.add_argument("--doc-id", type=int, default=1, help="Logical document ID (default: 1).")
    parser.add_argument("--max-size-mb", type=int, default=20, help="Max file size in MB (default: 20).")
    parser.add_argument("--max-pages", type=int, default=500, help="Max PDF pages (default: 500).")
    parser.add_argument("--ocr", action="store_true", help="Enable optional Tesseract OCR on scanned PDFs.")
    parser.add_argument("--no-sanitize", action="store_true", help="Disable prompt-injection delimiter escaping.")
    parser.add_argument("--output", help="Optional path to write JSON output instead of stdout.")
    args = parser.parse_args(argv)

    try:
        result = extract_document(
            args.file,
            document_id=args.doc_id,
            max_size_mb=args.max_size_mb,
            max_pages=args.max_pages,
            enable_ocr=args.ocr,
            sanitize=not args.no_sanitize,
        )
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        return 1

    rendered = json.dumps(result, indent=2, ensure_ascii=False)
    if args.output:
        Path(args.output).write_text(rendered, encoding="utf-8")
    else:
        print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
