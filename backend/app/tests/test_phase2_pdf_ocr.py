import io
from unittest.mock import MagicMock, patch
import pytest
from PIL import Image, ImageDraw

from app.core.config import settings
from app.core.exceptions import ProcessingException
from app.extractors.pdf_extractor import OCREngine, PDFExtractor
from app.services.embedding_service import EmbeddingService


def _build_text_pdf(pages_text: list[str]) -> bytes:
    """Builds a real, valid multi-page text PDF in pure Python without external binaries."""
    objects: list[bytes] = []
    # 1: Catalog, 2: Pages, 3: Font
    page_obj_nums = []
    next_obj = 4
    page_entries = []

    for text in pages_text:
        safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream_str = f"BT /F1 12 Tf 72 720 Td ({safe}) Tj ET".encode("latin-1")
        content_id = next_obj
        page_id = next_obj + 1
        next_obj += 2
        page_obj_nums.append(page_id)
        page_entries.append((content_id, page_id, stream_str))

    kids_str = " ".join(f"{pid} 0 R" for pid in page_obj_nums)
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_str}] /Count {len(page_obj_nums)} >>\nendobj\n".encode(
            "latin-1"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )

    for content_id, page_id, stream_bytes in page_entries:
        objects.append(
            f"{content_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )
        objects.append(
            f"{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>\nendobj\n".encode(
                "latin-1"
            )
        )

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode("latin-1"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return bytes(out)


def _build_image_pdf_bytes(width: int = 300, height: int = 120, label: str = "SCANNED") -> bytes:
    """Creates a real single-page image-only PDF using Pillow."""
    img = Image.new("RGB", (width, height), color="white")
    draw = ImageDraw.Draw(img)
    draw.text((20, 40), label, fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PDF")
    return buf.getvalue()


def test_text_pdf_extraction_preserves_pages(tmp_path):
    """Real multi-page text PDF extracts accurately with 1-indexed page numbers."""
    pdf_bytes = _build_text_pdf([
        "Page one financial summary.",
        "",  # blank page with no text and no images
        "Page three technical appendix.",
    ])
    pdf_path = tmp_path / "text_doc.pdf"
    pdf_path.write_bytes(pdf_bytes)

    extractor = PDFExtractor()
    pages = extractor.extract(str(pdf_path))

    assert len(pages) == 2
    assert pages[0]["page_number"] == 1
    assert "financial summary" in pages[0]["text"]
    assert pages[0]["extraction_source"] == "text"
    assert pages[1]["page_number"] == 3
    assert "technical appendix" in pages[1]["text"]


def test_scanned_pdf_fails_clearly_when_ocr_unavailable(tmp_path, monkeypatch):
    """Scanned image-only PDF returns a clear error when OCR is unavailable."""
    pdf_path = tmp_path / "scanned.pdf"
    pdf_path.write_bytes(_build_image_pdf_bytes())

    monkeypatch.setattr(
        OCREngine,
        "get_status",
        classmethod(
            lambda cls: {
                "available": False,
                "reason": "Tesseract binary missing in test env",
                "version": None,
                "command": None,
            }
        ),
    )

    extractor = PDFExtractor()
    with pytest.raises(ProcessingException) as exc_info:
        extractor.extract(str(pdf_path))

    assert "ocr is required" in str(exc_info.value).lower()
    assert "[1]" in str(exc_info.value)


def test_scanned_pdf_extracts_with_ocr_when_available(tmp_path, monkeypatch):
    """Scanned image-only PDF extracts OCR text with accurate page number when Tesseract is available."""
    pdf_path = tmp_path / "scanned_ok.pdf"
    pdf_path.write_bytes(_build_image_pdf_bytes(400, 150, "INVOICE 2026"))

    monkeypatch.setattr(
        OCREngine,
        "get_status",
        classmethod(
            lambda cls: {
                "available": True,
                "reason": None,
                "version": "5.3.0",
                "command": "tesseract",
            }
        ),
    )
    monkeypatch.setattr(OCREngine, "resolve_tesseract_cmd", classmethod(lambda cls: "tesseract"))

    with patch("pytesseract.image_to_string", return_value="Invoice Total: $4,250.00"):
        extractor = PDFExtractor()
        pages = extractor.extract(str(pdf_path))

    assert len(pages) == 1
    assert pages[0]["page_number"] == 1
    assert pages[0]["extraction_source"] == "ocr"
    assert "Invoice Total: $4,250.00" in pages[0]["text"]


def test_mixed_pdf_preserves_text_and_ocr_and_skips_tiny_and_duplicate_images(tmp_path, monkeypatch):
    """Mixed PDF combines native text and OCR text while avoiding duplicate or tiny-icon OCR."""
    # Create a mixed-like scenario via pypdf page mocks + real image bytes
    small_img_buf = io.BytesIO()
    Image.new("RGB", (20, 20), color="black").save(small_img_buf, format="PNG")
    large_img_buf = io.BytesIO()
    Image.new("RGB", (300, 120), color="white").save(large_img_buf, format="PNG")

    small_bytes = small_img_buf.getvalue()
    large_bytes = large_img_buf.getvalue()

    img_small = MagicMock()
    img_small.data = small_bytes
    img_large_1 = MagicMock()
    img_large_1.data = large_bytes
    img_large_2 = MagicMock()
    img_large_2.data = large_bytes  # identical duplicate image

    page1 = MagicMock()
    page1.extract_text.return_value = "Quarterly Architecture Overview with enough baseline text."
    page1.images = [img_small, img_large_1, img_large_2]

    mock_reader = MagicMock()
    mock_reader.is_encrypted = False
    mock_reader.pages = [page1]

    pdf_path = tmp_path / "mixed.pdf"
    pdf_path.write_bytes(b"%PDF-1.4 dummy")

    monkeypatch.setattr("app.extractors.pdf_extractor.fitz", None)
    monkeypatch.setattr(
        OCREngine,
        "get_status",
        classmethod(
            lambda cls: {
                "available": True,
                "reason": None,
                "version": "5.3.0",
                "command": "tesseract",
            }
        ),
    )
    monkeypatch.setattr(OCREngine, "resolve_tesseract_cmd", classmethod(lambda cls: "tesseract"))

    ocr_calls = []

    def fake_ocr(img, timeout=30):
        ocr_calls.append(img.size)
        return "Diagram Caption: Microservice Event Bus"

    with patch("app.extractors.pdf_extractor.PdfReader", return_value=mock_reader), patch(
        "pytesseract.image_to_string", side_effect=fake_ocr
    ):
        extractor = PDFExtractor()
        pages = extractor.extract(str(pdf_path))

    assert len(pages) == 1
    assert pages[0]["extraction_source"] == "mixed"
    assert "Quarterly Architecture Overview" in pages[0]["text"]
    assert "Diagram Caption: Microservice Event Bus" in pages[0]["text"]
    # Only the 300x120 image was OCR'd once (small 20x20 skipped, duplicate cached!)
    assert ocr_calls == [(300, 120)]


def test_empty_corrupted_and_page_limit_pdfs_fail_gracefully(tmp_path, monkeypatch):
    """Empty, corrupted, and oversized-page-count PDFs raise meaningful ProcessingExceptions."""
    extractor = PDFExtractor()

    # 1. Empty 0-byte file
    empty_pdf = tmp_path / "empty.pdf"
    empty_pdf.write_bytes(b"")
    with pytest.raises(ProcessingException, match="empty"):
        extractor.extract(str(empty_pdf))

    # 2. Corrupted PDF bytes
    bad_pdf = tmp_path / "corrupt.pdf"
    bad_pdf.write_bytes(b"NOT A VALID PDF FILE")
    with pytest.raises(ProcessingException):
        extractor.extract(str(bad_pdf))

    # 3. Page count limit exceeded
    pdf_3pages = tmp_path / "three_pages.pdf"
    pdf_3pages.write_bytes(_build_text_pdf(["One", "Two", "Three"]))
    monkeypatch.setattr(settings, "MAX_PDF_PAGES", 2)
    with pytest.raises(ProcessingException, match="exceeding the configured limit"):
        extractor.extract(str(pdf_3pages))


def test_upload_scanned_pdf_surfaces_ocr_failure_and_prevents_duplicate_retry(client, monkeypatch):
    """Uploading a scanned PDF without OCR marks document Failed with OCR error; Ready doc skips duplicate retry."""
    monkeypatch.setattr(
        OCREngine,
        "get_status",
        classmethod(
            lambda cls: {
                "available": False,
                "reason": "Tesseract OCR binary not installed",
                "version": None,
                "command": None,
            }
        ),
    )

    reg = client.post(
        "/api/v1/auth/register",
        json={"name": "OCR User", "email": "ocr@example.com", "password": "Password123"},
    )
    assert reg.status_code == 201
    token = client.post(
        "/api/v1/auth/login",
        json={"username": "ocr@example.com", "password": "Password123"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    scanned_bytes = _build_image_pdf_bytes()
    res = client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": ("scan.pdf", io.BytesIO(scanned_bytes), "application/pdf")},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "Failed"
    assert "ocr is required" in body["error_message"].lower()

    # Now upload a valid text PDF with mocked embeddings and test /retry skips duplicate extraction unless force=true
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [[0.1] * 768 for _ in texts]),
    )
    text_pdf_bytes = _build_text_pdf(["Valid text PDF content on page one."])
    res_ok = client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": ("valid.pdf", io.BytesIO(text_pdf_bytes), "application/pdf")},
    )
    assert res_ok.status_code == 201
    doc_id = res_ok.json()["id"]
    assert res_ok.json()["status"] == "Ready"
    initial_job_count = len(res_ok.json()["jobs"])

    retry_noop = client.post(f"/api/v1/documents/{doc_id}/retry", headers=headers)
    assert retry_noop.status_code == 200
    assert len(retry_noop.json()["jobs"]) == initial_job_count
