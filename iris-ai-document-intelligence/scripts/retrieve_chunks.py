#!/usr/bin/env python3
"""Standalone evidence chunker and balanced multi-document retriever.

Uses only the Python standard library. Accepts one or more JSON outputs generated
by scripts/extract_document.py and returns RetrievedEvidence-compatible JSON.

Zero external API keys, zero ChromaDB server required, zero network calls.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

TOKEN_RE = re.compile(r"[a-z0-9]{2,}")


def chunk_text(text: str, chunk_size: int = 700, chunk_overlap: int = 100) -> List[str]:
    clean = (text or "").strip()
    if not clean:
        return []
    if len(clean) <= chunk_size:
        return [clean]

    chunks: List[str] = []
    step = max(1, chunk_size - chunk_overlap)
    start = 0
    while start < len(clean):
        end = min(len(clean), start + chunk_size)
        if end < len(clean):
            boundary = clean.rfind(" ", start + chunk_size // 2, end)
            if boundary > start:
                end = boundary
        piece = clean[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(clean):
            break
        start = max(start + 1, end - chunk_overlap) if step > 0 else end
    return chunks


def lexical_score(query: str, content: str) -> float:
    q_tokens = set(TOKEN_RE.findall((query or "").lower()))
    c_tokens = set(TOKEN_RE.findall((content or "").lower()))
    if not q_tokens or not c_tokens:
        return 0.0
    overlap = len(q_tokens & c_tokens)
    recall = overlap / len(q_tokens)
    precision_bonus = overlap / max(len(c_tokens), 1)
    return round(min(1.0, 0.85 * recall + 0.15 * min(1.0, precision_bonus * 4.0)), 4)


def retrieve_chunks(
    documents: List[Dict[str, Any]],
    query: str,
    *,
    top_k: int = 8,
    similarity_threshold: float = 0.05,
    chunk_size: int = 700,
    chunk_overlap: int = 100,
) -> Dict[str, Any]:
    candidates_by_doc: Dict[int, List[Dict[str, Any]]] = {}
    used_doc_ids: set[int] = set()
    reassigned_ids: List[Dict[str, Any]] = []

    for doc in documents:
        raw_doc_id = int(doc.get("document_id", 1))
        doc_id = raw_doc_id
        if doc_id in used_doc_ids:
            doc_id = max(used_doc_ids, default=0) + 1
            reassigned_ids.append(
                {
                    "document_name": str(doc.get("display_name") or f"Document #{doc_id}"),
                    "original_document_id": raw_doc_id,
                    "assigned_document_id": doc_id,
                }
            )
        used_doc_ids.add(doc_id)

        doc_name = str(doc.get("display_name") or f"Document #{doc_id}")
        pages = doc.get("pages") or []
        doc_hits: List[Dict[str, Any]] = []

        for page in pages:
            page_num = int(page.get("page_number", 1))
            for idx, piece in enumerate(
                chunk_text(str(page.get("text") or ""), chunk_size=chunk_size, chunk_overlap=chunk_overlap)
            ):
                score = lexical_score(query, piece)
                if score >= similarity_threshold:
                    doc_hits.append(
                        {
                            "document_id": doc_id,
                            "document_name": doc_name,
                            "chunk_id": f"doc{doc_id}-p{page_num}-c{idx}",
                            "page_number": page_num,
                            "relevance_score": score,
                            "content": piece,
                        }
                    )

        doc_hits.sort(key=lambda h: h["relevance_score"], reverse=True)
        candidates_by_doc[doc_id] = doc_hits

    # Balanced multi-document selection: round-robin top hits before filling remaining slots
    selected: List[Dict[str, Any]] = []
    seen_texts = set()
    if len(candidates_by_doc) > 1:
        max_len = max((len(v) for v in candidates_by_doc.values()), default=0)
        for rank_idx in range(max_len):
            for doc_id in sorted(candidates_by_doc.keys()):
                hits = candidates_by_doc[doc_id]
                if rank_idx >= len(hits):
                    continue
                cand = hits[rank_idx]
                norm = cand["content"].strip().lower()
                if norm in seen_texts:
                    continue
                seen_texts.add(norm)
                selected.append(cand)
                if len(selected) >= top_k:
                    break
            if len(selected) >= top_k:
                break
    else:
        for hits in candidates_by_doc.values():
            for cand in hits:
                norm = cand["content"].strip().lower()
                if norm in seen_texts:
                    continue
                seen_texts.add(norm)
                selected.append(cand)
                if len(selected) >= top_k:
                    break

    selected.sort(key=lambda h: h["relevance_score"], reverse=True)
    for idx, item in enumerate(selected):
        item["evidence_id"] = f"Ev-{idx}"

    return {
        "query": query,
        "retrieval_mode": "lexical",
        "total_hits": len(selected),
        "documents_covered": len({s["document_id"] for s in selected}),
        "reassigned_document_ids": reassigned_ids,
        "evidence": selected,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Chunk and retrieve ranked evidence from extract_document.py JSON outputs."
    )
    parser.add_argument("inputs", nargs="+", help="One or more extracted document JSON files.")
    parser.add_argument("--query", required=True, help="Search query or task text.")
    parser.add_argument("--top-k", type=int, default=8, help="Max evidence passages (default: 8).")
    parser.add_argument(
        "--threshold", type=float, default=0.05, help="Minimum lexical score (default: 0.05)."
    )
    parser.add_argument("--chunk-size", type=int, default=700, help="Chunk size in chars (default: 700).")
    parser.add_argument("--chunk-overlap", type=int, default=100, help="Chunk overlap in chars (default: 100).")
    parser.add_argument("--output", help="Optional path to write JSON output instead of stdout.")
    args = parser.parse_args(argv)

    try:
        docs = [json.loads(Path(p).read_text(encoding="utf-8")) for p in args.inputs]
        result = retrieve_chunks(
            docs,
            args.query,
            top_k=max(1, min(args.top_k, 50)),
            similarity_threshold=max(0.0, min(args.threshold, 1.0)),
            chunk_size=max(100, args.chunk_size),
            chunk_overlap=max(0, min(args.chunk_overlap, args.chunk_size // 2)),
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
