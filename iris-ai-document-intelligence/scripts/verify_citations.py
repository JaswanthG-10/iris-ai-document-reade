#!/usr/bin/env python3
"""Deterministic citation reference and numeric checker for Iris AI Document Intelligence.

Checks ONLY:
1. Whether cited document_id, chunk_id, and page_number values exist in source JSON.
2. Whether inline [Ev-N] references exist in source evidence JSON.
3. Whether numeric values in the draft answer appear in the cited source text.

IMPORTANT: A script cannot prove semantic claim entailment. The verification role
must still compare each factual claim directly against the cited text.

Uses only the Python standard library. Zero network calls.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

INSUFFICIENT_MARKERS = (
    "couldn't find enough evidence",
    "could not find enough evidence",
    "insufficient evidence",
    "no extractable content",
)
EV_REF_RE = re.compile(r"\[Ev-(\d+)\]")
CITATION_LABEL_RE = re.compile(
    r"\[Ev-\d+\]|\[Sum-\d+\]|\b(?:page|doc(?:ument)?|section)\s*\.?\s*\d+|\bp\.\s*\d+",
    re.IGNORECASE,
)
NUMBER_RE = re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?")


def _extract_numbers(text: str) -> List[str]:
    """Extracts normalized numeric tokens (commas stripped) after removing citation labels."""
    scrubbed = CITATION_LABEL_RE.sub(" ", text or "")
    out: List[str] = []
    seen: set[str] = set()
    for match in NUMBER_RE.findall(scrubbed):
        norm = match.replace(",", "")
        if norm not in seen:
            seen.add(norm)
            out.append(norm)
    return out


def _index_sources(
    source_payloads: List[Dict[str, Any]],
) -> tuple[Dict[int, int], Dict[tuple[int, str], Optional[int]], Dict[tuple[int, str], str], set[str]]:
    doc_max_pages: Dict[int, int] = {}
    chunk_pages: Dict[tuple[int, str], Optional[int]] = {}
    chunk_texts: Dict[tuple[int, str], str] = {}
    evidence_ids: set[str] = set()

    for payload in source_payloads:
        if "evidence" in payload and isinstance(payload["evidence"], list):
            for ev in payload["evidence"]:
                doc_id = int(ev["document_id"])
                chunk_id = str(ev.get("chunk_id") or ev.get("evidence_id") or "")
                page = ev.get("page_number")
                text = str(ev.get("content") or "")
                if page is not None:
                    page = int(page)
                    doc_max_pages[doc_id] = max(doc_max_pages.get(doc_id, 0), page)
                if chunk_id:
                    chunk_pages[(doc_id, chunk_id)] = page
                    chunk_texts[(doc_id, chunk_id)] = text
                if ev.get("evidence_id"):
                    evidence_ids.add(str(ev["evidence_id"]))
        elif "pages" in payload and isinstance(payload["pages"], list):
            doc_id = int(payload.get("document_id", 1))
            max_page = int(payload.get("page_count") or len(payload["pages"]))
            doc_max_pages[doc_id] = max(doc_max_pages.get(doc_id, 0), max_page)
            for page in payload["pages"]:
                p_num = int(page.get("page_number", 1))
                text = str(page.get("text") or "")
                key = (doc_id, f"doc{doc_id}-p{p_num}")
                chunk_pages[key] = p_num
                chunk_texts[key] = text
                if page.get("chunk_id"):
                    alt_key = (doc_id, str(page["chunk_id"]))
                    chunk_pages[alt_key] = p_num
                    chunk_texts[alt_key] = text

    return doc_max_pages, chunk_pages, chunk_texts, evidence_ids


def verify_citations(
    source_payloads: List[Dict[str, Any]],
    draft: Dict[str, Any],
) -> Dict[str, Any]:
    doc_max_pages, chunk_pages, chunk_texts, evidence_ids = _index_sources(source_payloads)
    answer_text = str(draft.get("answer") or draft.get("final_answer") or "").strip()
    citations = draft.get("citations") or []
    insufficient = any(marker in answer_text.lower() for marker in INSUFFICIENT_MARKERS)

    checked_citations: List[Dict[str, Any]] = []
    valid_count = 0
    fabricated_count = 0
    invalid_page_count = 0
    unsupported_claims: List[str] = []
    unmatched_numbers: List[str] = []
    notes: List[str] = []
    cited_text_corpus: List[str] = []

    for cite in citations:
        if not isinstance(cite, dict):
            fabricated_count += 1
            notes.append("Rejected malformed citation object.")
            continue
        doc_id = cite.get("document_id")
        if doc_id is None or int(doc_id) not in doc_max_pages:
            fabricated_count += 1
            notes.append(f"Rejected citation referencing unknown document_id={doc_id}.")
            continue

        doc_id = int(doc_id)
        chunk_id = str(cite.get("chunk_id") or "")
        page_number = cite.get("page_number")

        if chunk_id and (doc_id, chunk_id) not in chunk_pages:
            fabricated_count += 1
            notes.append(f"Rejected fabricated chunk_id='{chunk_id}' for document_id={doc_id}.")
            continue

        if page_number is not None:
            p_int = int(page_number)
            max_page = doc_max_pages[doc_id]
            if p_int < 1 or (max_page > 0 and p_int > max_page):
                invalid_page_count += 1
                notes.append(f"Invalid page_number={p_int} for document_id={doc_id} (max={max_page}).")
                continue
            expected_page = chunk_pages.get((doc_id, chunk_id)) if chunk_id else None
            if expected_page is not None and p_int != expected_page:
                invalid_page_count += 1
                notes.append(
                    f"Page mismatch p.{p_int} != source page p.{expected_page} for chunk '{chunk_id}'."
                )
                continue

        if chunk_id and (doc_id, chunk_id) in chunk_texts:
            cited_text_corpus.append(chunk_texts[(doc_id, chunk_id)])
        else:
            for (d_id, _), txt in chunk_texts.items():
                if d_id == doc_id:
                    cited_text_corpus.append(txt)

        valid_count += 1
        checked_copy = dict(cite)
        checked_copy["reference_valid"] = True
        checked_citations.append(checked_copy)

    if evidence_ids:
        for ref_num in sorted(set(EV_REF_RE.findall(answer_text))):
            token = f"Ev-{ref_num}"
            if token not in evidence_ids:
                fabricated_count += 1
                unsupported_claims.append(f"Inline reference [{token}] not found in source evidence.")

    # Check that every numeric value in the draft answer appears in the cited source text
    if not insufficient and answer_text and valid_count > 0:
        source_numbers = set(_extract_numbers("\n".join(cited_text_corpus)))
        for num in _extract_numbers(answer_text):
            if num not in source_numbers:
                unmatched_numbers.append(num)
                notes.append(
                    f"Number '{num}' in draft answer does not appear in any cited source chunk."
                )

    total_checked = len(citations)
    references_and_numbers_ok = (
        fabricated_count == 0
        and invalid_page_count == 0
        and len(unsupported_claims) == 0
        and len(unmatched_numbers) == 0
        and (insufficient or valid_count > 0)
    )

    return {
        "references_and_numbers_ok": references_and_numbers_ok,
        "verification_scope": (
            "Checks citation references, page bounds, inline [Ev-N] tags, and numeric values only. "
            "It cannot prove semantic claim support; the verification role must compare each claim against the cited text."
        ),
        "total_citations_checked": total_checked,
        "valid_citations": valid_count,
        "fabricated_references": fabricated_count,
        "invalid_page_references": invalid_page_count,
        "unmatched_numbers": unmatched_numbers,
        "unsupported_claims": unsupported_claims,
        "insufficient_evidence": insufficient,
        "notes": notes,
        "checked_citations": checked_citations,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check citation references, [Ev-N] tags, and numeric values against source JSON."
    )
    parser.add_argument(
        "--sources",
        nargs="+",
        required=True,
        help="One or more JSON files from extract_document.py or retrieve_chunks.py.",
    )
    parser.add_argument(
        "--draft",
        required=True,
        help="JSON file containing {'answer': '...', 'citations': [...]}.",
    )
    parser.add_argument("--output", help="Optional path to write JSON report instead of stdout.")
    args = parser.parse_args(argv)

    try:
        source_payloads = [json.loads(Path(p).read_text(encoding="utf-8")) for p in args.sources]
        draft_payload = json.loads(Path(args.draft).read_text(encoding="utf-8"))
        report = verify_citations(source_payloads, draft_payload)
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        return 1

    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    if args.output:
        Path(args.output).write_text(rendered, encoding="utf-8")
    else:
        print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
