"""Portable skill test suite for iris-ai-document-intelligence/.

Runs from a fresh clone via:
    python -m unittest tests/skill/test_skill_bugs.py -v
"""

import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SKILL_DIR = REPO_ROOT / "iris-ai-document-intelligence"
SCRIPTS_DIR = SKILL_DIR / "scripts"


def run_cli(script_name: str, args: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / script_name), *args],
        capture_output=True,
        text=True,
        check=False,
    )


def build_text_pdf(pages_text: list[str]) -> bytes:
    objects = []
    page_obj_nums = []
    next_obj = 4
    page_entries = []
    for text in pages_text:
        safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream_str = f"BT /F1 12 Tf 72 720 Td ({safe}) Tj ET".encode("latin-1")
        page_obj_nums.append(next_obj + 1)
        page_entries.append((next_obj, next_obj + 1, stream_str))
        next_obj += 2
    kids_str = " ".join(f"{pid} 0 R" for pid in page_obj_nums)
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_str}] /Count {len(page_obj_nums)} >>\nendobj\n".encode("latin-1")
    )
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")
    for cid, pid, sb in page_entries:
        objects.append(
            f"{cid} 0 obj\n<< /Length {len(sb)} >>\nstream\n".encode("latin-1")
            + sb
            + b"\nendstream\nendobj\n"
        )
        objects.append(
            f"{pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {cid} 0 R >>\nendobj\n".encode("latin-1")
        )
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(out)


def build_scanned_pdf() -> bytes:
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (300, 120), color="white")
    ImageDraw.Draw(img).text((20, 40), "SCANNED 2026", fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PDF")
    return buf.getvalue()


class TestSkillBugs(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.td = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_1_duplicate_document_ids_preserved_and_verifiable(self):
        doc_a = self.td / "paper_a.txt"
        doc_b = self.td / "paper_b.txt"
        doc_a.write_text("Distributed caching delivers 15ms latency on read workloads.", encoding="utf-8")
        doc_b.write_text("Batch processing delivers 120ms latency with lower cost.", encoding="utf-8")

        ja = self.td / "a.json"
        jb = self.td / "b.json"
        self.assertEqual(run_cli("extract_document.py", [str(doc_a), "--output", str(ja)]).returncode, 0)
        self.assertEqual(run_cli("extract_document.py", [str(doc_b), "--output", str(jb)]).returncode, 0)

        ev_json = self.td / "evidence.json"
        r = run_cli(
            "retrieve_chunks.py",
            [str(ja), str(jb), "--query", "latency", "--top-k", "4", "--output", str(ev_json)],
        )
        self.assertEqual(r.returncode, 0, r.stderr)
        ev_data = json.loads(ev_json.read_text(encoding="utf-8"))

        self.assertEqual(ev_data["documents_covered"], 2)
        ids = {item["document_id"] for item in ev_data["evidence"]}
        names = {item["document_name"] for item in ev_data["evidence"]}
        self.assertEqual(len(ids), 2)
        self.assertEqual(names, {"paper_a.txt", "paper_b.txt"})
        all_text = " ".join(item["content"] for item in ev_data["evidence"])
        self.assertIn("15ms", all_text)
        self.assertIn("120ms", all_text)

        for item in ev_data["evidence"]:
            self.assertTrue(item["chunk_id"].startswith(f"doc{item['document_id']}-"))

        citations = [
            {
                "document_id": item["document_id"],
                "document_name": item["document_name"],
                "chunk_id": item["chunk_id"],
                "page_number": item["page_number"],
            }
            for item in ev_data["evidence"]
        ]
        draft = self.td / "draft_multi.json"
        draft.write_text(
            json.dumps(
                {
                    "answer": "Paper A reports 15ms latency [Ev-0] and Paper B reports 120ms latency [Ev-1].",
                    "citations": citations,
                }
            ),
            encoding="utf-8",
        )
        vr = run_cli("verify_citations.py", ["--sources", str(ev_json), "--draft", str(draft)])
        self.assertEqual(vr.returncode, 0, vr.stderr)
        rep = json.loads(vr.stdout)
        self.assertTrue(rep["references_and_numbers_ok"], rep)
        self.assertEqual(rep["valid_citations"], 2)

    def test_2_docx_tables_extracted_in_order_and_table_only_succeeds(self):
        import docx

        mixed_path = self.td / "mixed.docx"
        d = docx.Document()
        d.add_paragraph("Before table marker.")
        tbl = d.add_table(rows=2, cols=2)
        tbl.cell(0, 0).text = "Metric"
        tbl.cell(0, 1).text = "Value"
        tbl.cell(1, 0).text = "P95 Latency"
        tbl.cell(1, 1).text = "42ms"
        d.add_paragraph("After table marker.")
        d.save(str(mixed_path))

        r = run_cli("extract_document.py", [str(mixed_path)])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        text = "\n".join(p["text"] for p in data["pages"])
        self.assertIn("Before table marker.", text)
        self.assertIn("P95 Latency", text)
        self.assertIn("42ms", text)
        self.assertIn("After table marker.", text)
        self.assertLess(text.index("Before table marker."), text.index("P95 Latency"))
        self.assertLess(text.index("P95 Latency"), text.index("After table marker."))
        self.assertGreaterEqual(data["table_count_estimate"], 2)

        only_tbl_path = self.td / "table_only.docx"
        d2 = docx.Document()
        t2 = d2.add_table(rows=2, cols=2)
        t2.cell(0, 0).text = "Region"
        t2.cell(0, 1).text = "Uptime"
        t2.cell(1, 0).text = "EU"
        t2.cell(1, 1).text = "99.95%"
        d2.save(str(only_tbl_path))

        r2 = run_cli("extract_document.py", [str(only_tbl_path)])
        self.assertEqual(r2.returncode, 0, r2.stderr)
        d2_data = json.loads(r2.stdout)
        d2_text = "\n".join(p["text"] for p in d2_data["pages"])
        self.assertIn("99.95%", d2_text)

    def test_3_tab_separated_txt_detects_tables_before_normalization(self):
        tsv_path = self.td / "metrics.txt"
        tsv_path.write_text(
            "Quarter\tRevenue\tLatency\nQ1\t10.5\t15\nQ2\t12.0\t12\n",
            encoding="utf-8",
        )
        r = run_cli("extract_document.py", [str(tsv_path)])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertGreaterEqual(data["table_count_estimate"], 3, f"Got: {data['table_count_estimate']}")

    def test_4_verify_citations_flags_false_numeric_claim_and_honest_schema(self):
        src_path = self.td / "source.txt"
        src_path.write_text("System achieved 15ms latency and 99.9% uptime.", encoding="utf-8")
        src_json = self.td / "source.json"
        self.assertEqual(run_cli("extract_document.py", [str(src_path), "--output", str(src_json)]).returncode, 0)

        ev_json = self.td / "ev.json"
        self.assertEqual(
            run_cli("retrieve_chunks.py", [str(src_json), "--query", "latency uptime", "--output", str(ev_json)]).returncode,
            0,
        )
        ev = json.loads(ev_json.read_text(encoding="utf-8"))["evidence"][0]

        false_draft = self.td / "false_num.json"
        false_draft.write_text(
            json.dumps(
                {
                    "answer": "System achieved 999ms latency and 42% uptime [Ev-0] [Ev-99].",
                    "citations": [
                        {
                            "document_id": ev["document_id"],
                            "chunk_id": ev["chunk_id"],
                            "page_number": ev["page_number"],
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
        vr = run_cli("verify_citations.py", ["--sources", str(ev_json), "--draft", str(false_draft)])
        self.assertEqual(vr.returncode, 0, vr.stderr)
        rep = json.loads(vr.stdout)

        self.assertIn("references_and_numbers_ok", rep)
        self.assertIn("verification_scope", rep)
        self.assertIn("unmatched_numbers", rep)
        self.assertFalse(rep["references_and_numbers_ok"])
        self.assertTrue(any("999" in n for n in rep["unmatched_numbers"]))
        self.assertTrue(any("42" in n for n in rep["unmatched_numbers"]))
        self.assertGreaterEqual(rep["fabricated_references"], 1)

    def test_5_real_text_pdf_extraction(self):
        pdf_path = self.td / "real_text.pdf"
        pdf_path.write_bytes(
            build_text_pdf(
                [
                    "Page one reports revenue of $12.5M in Q1.",
                    "Page two confirms failover target is 15 minutes.",
                ]
            )
        )
        r = run_cli("extract_document.py", [str(pdf_path)])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["page_count"], 2)
        self.assertFalse(data["needs_ocr"])
        self.assertIn("$12.5M", data["pages"][0]["text"])
        self.assertIn("15 minutes", data["pages"][1]["text"])

    def test_6_scanned_pdf_flags_needs_ocr_and_runs_only_if_tesseract_present(self):
        scan_path = self.td / "scan.pdf"
        scan_path.write_bytes(build_scanned_pdf())
        r = run_cli("extract_document.py", [str(scan_path)])
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertTrue(data["needs_ocr"])
        self.assertTrue(data["ocr_warnings"])
        if shutil.which("tesseract"):
            r_ocr = run_cli("extract_document.py", [str(scan_path), "--ocr"])
            self.assertEqual(r_ocr.returncode, 0, r_ocr.stderr)

    def test_7_skill_docs_honesty_and_no_script_fallback(self):
        skill_md = (SKILL_DIR / "SKILL.md").read_text(encoding="utf-8").lower()
        self.assertIn("without scripts", skill_md)
        self.assertIn("not automated", skill_md)
        self.assertIn("one host agent", skill_md)
        self.assertIn("iris_api_base_url", skill_md)
        self.assertIn("optional", skill_md)
        ver_md = (SKILL_DIR / "agents" / "verification.md").read_text(encoding="utf-8").lower()
        self.assertIn("derived", ver_md)
        self.assertIn("arithmetic", ver_md)


if __name__ == "__main__":
    unittest.main(verbosity=2)
