#!/usr/bin/env python3
"""Deterministic citation verifier for Iris AI Document Intelligence.

Validates generated answers and citations against authoritative source JSON produced
by scripts/retrieve_chunks.py or scripts/extract_document.py.
Uses only the Python standard library. Zero network calls, zero LLM rubber-stamping.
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


def _index_sources(source_payloads: List[Dict[str, Any]]) -> tuple[Dict[int, int], Dict[tuple[int, str], Optional[int]], set[str]]:
    doc_max_pages: Dict[int, int] = {}
    chunk_pages: Dict[tuple[int, str], Optional[int]] = {}
    evidence_ids: set[str] = set()

    for payload in source_payloads:
        if "evidence" in payload and isinstance(payload["evidence"], list):
            for ev in payload["evidence"]:
                doc_id = int(ev["document_id"])
                chunk_id = str(ev.get("chunk_id") or ev.get("evidence_id") or "")
                page = ev.get("page_number")
                if page is not None:
                    page = int(page)
                    doc_max_pages[doc_id] = max(doc_max_pages.get(doc_id, 0), page)
                if chunk_id:
                    chunk_pages[(doc_id, chunk_id)] = page
                if ev.get("evidence_id"):
                    evidence_ids.add(str(ev["evidence_id"]))
        elif "pages" in payload and isinstance(payload["pages"], list):
            doc_id = int(payload.get("document_id", 1))
            max_page = int(payload.get("page_count") or len(payload["pages"]))
            doc_max_pages[doc_id] = max(doc_max_pages.get(doc_id, 0), max_page)
            for page in payload["pages"]:
                p_num = int(page.get("page_number", 1))
                chunk_pages[(doc_id, f"doc{doc_id}-p{p_num}")] = p_num
                if page.get("chunk_id"):
                    chunk_pages[(doc_id, str(page["chunk_id"]))] = p_num

    return doc_max_pages, chunk_pages, evidence_ids


def verify_citations(
    source_payloads: List[Dict[str, Any]],
    draft: Dict[str, Any],
) -> Dict[str, Any]:
    doc_max_pages, chunk_pages, evidence_ids = _index_sources(source_payloads)
    answer_text = str(draft.get("answer") or draft.get("final_answer") or "").strip()
    citations = draft.get("citations") or []
    insufficient = any(marker in answer_text.lower() for marker in INSUFFICIENT_MARKERS)

    verified_citations: List[Dict[str, Any]] = []
    valid_count = 0
    fabricated_count = 0
    invalid_page_count = 0
    unsupported_claims: List[str] = []
    notes: List[str] = []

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

        # Require matching chunk when chunk_id is present; otherwise require valid page in document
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

        valid_count += 1
        verified_copy = dict(cite)
        verified_copy["verified"] = True
        verified_citations.append(verified_copy)

    if evidence_ids:
        for ref_num in sorted(set(EV_REF_RE.findall(answer_text))):
            token = f"Ev-{ref_num}"
            if token not in evidence_ids:
                fabricated_count += 1
                unsupported_claims.append(f"Inline reference [{token}] not found in source evidence.")

    total_checked = len(citations)
    if insufficient:
        groundedness = 1.0 if (fabricated_count == 0 and invalid_page_count == 0) else 0.0
    elif total_checked == 0:
        groundedness = 0.0 if answer_text else 1.0
    else:
        groundedness = round(valid_count / total_checked, 3)

    verified = (
        fabricated_count == 0
        and invalid_page_count == 0
        and len(unsupported_claims) == 0
        and (insufficient or valid_count > 0)
    )

    return {
        "verified": verified,
        "groundedness_score": max(0.0, min(1.0, groundedness)),
        "total_citations_checked": total_checked,
        "valid_citations": valid_count,
        "fabricated_citations": fabricated_count,
        "invalid_page_references": invalid_page_count,
        "unsupported_claims": unsupported_claims,
        "insufficient_evidence": insufficient,
        "notes": notes,
        "verified_citations": verified_citations,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify answer citations against authoritative extracted/retrieved JSON."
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
