import logging
import re
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.document import DocumentChunk
from app.services.embedding_service import EmbeddingService, RerankerService
from app.services.vector_service import VectorService

logger = logging.getLogger("documind")


class RetrievalService:
    """Multi-stage document retrieval service with strict tenant isolation and real similarity scores."""

    @staticmethod
    def _lexical_overlap_score(query: str, content: str) -> float:
        """Computes bounded lexical Jaccard/recall overlap [0.0..0.7] if vector index is missing."""
        q_tokens = {t for t in re.findall(r"[a-z0-9]{2,}", (query or "").lower())}
        c_tokens = {t for t in re.findall(r"[a-z0-9]{2,}", (content or "").lower())}
        if not q_tokens or not c_tokens:
            return 0.0
        overlap = len(q_tokens & c_tokens)
        return round(min(0.7, (overlap / len(q_tokens)) * 0.7), 4)

    @classmethod
    def retrieve_context(
        cls,
        user_id: int,
        query: str,
        selected_doc_ids: Optional[List[int]] = None,
        top_k: int = 5,
        similarity_threshold: float = 0.15,
        db: Optional[Session] = None,
    ) -> List[Dict[str, Any]]:
        """Retrieve relevant document chunks using vector similarity and optional explicit reranking."""
        if not query or not query.strip():
            return []

        logger.info(f"Retrieving context for query (Tenant: {user_id}, Docs: {selected_doc_ids})")

        # 1. Generate query embedding (raises ProviderException(provider="embedding") on failure)
        query_embedding = EmbeddingService.embed_text(query)
        if not query_embedding:
            logger.warning("Empty query embedding returned.")
            return []

        # 2. Vector search (balanced per-document retrieval for multi-doc queries)
        candidates: List[Dict[str, Any]] = []
        if selected_doc_ids and len(selected_doc_ids) > 1:
            per_doc_k = max(2, min(top_k, 5))
            seen_vec_ids = set()
            for doc_id in selected_doc_ids:
                doc_hits = VectorService.query_chunks(
                    user_id=user_id,
                    query_embedding=query_embedding,
                    selected_doc_ids=[doc_id],
                    top_k=per_doc_k,
                )
                for hit in doc_hits:
                    if hit["vector_id"] not in seen_vec_ids:
                        seen_vec_ids.add(hit["vector_id"])
                        candidates.append(hit)
        else:
            candidate_k = max(top_k * 2, 10) if RerankerService.is_enabled() else top_k
            candidates = VectorService.query_chunks(
                user_id=user_id,
                query_embedding=query_embedding,
                selected_doc_ids=selected_doc_ids,
                top_k=candidate_k,
            )

        # Enforce strict selected_doc_ids filter
        if selected_doc_ids:
            allowed_set = set(selected_doc_ids)
            candidates = [c for c in candidates if c.get("document_id") in allowed_set]

        # 3. Lexical SQL fallback ONLY when vector store returned 0 rows (e.g. out-of-sync index),
        # strictly enforcing user_id ownership and honest lexical similarity scoring.
        if not candidates and db is not None:
            query_filter = [DocumentChunk.user_id == user_id]
            if selected_doc_ids:
                query_filter.append(DocumentChunk.document_id.in_(selected_doc_ids))
            sql_chunks = (
                db.query(DocumentChunk)
                .filter(*query_filter)
                .order_by(DocumentChunk.chunk_index.asc())
                .limit(50)
                .all()
            )
            for chunk in sql_chunks:
                score = cls._lexical_overlap_score(query, chunk.content)
                if score > 0.0:
                    candidates.append(
                        {
                            "vector_id": chunk.vector_id,
                            "chunk_id": chunk.vector_id,
                            "chunk_index": chunk.chunk_index,
                            "content": chunk.content,
                            "document_id": chunk.document_id,
                            "page_number": chunk.page_number,
                            "relevance_score": score,
                        }
                    )

        if not candidates:
            return []

        # 4. Apply similarity threshold strictly (no threshold bypass)
        filtered_results = [
            c for c in candidates if float(c.get("relevance_score", 0.0)) >= similarity_threshold
        ]
        if not filtered_results:
            return []

        # 5. Deduplicate identical content, keeping highest similarity candidate
        filtered_results.sort(key=lambda c: float(c.get("relevance_score", 0.0)), reverse=True)
        seen_contents = set()
        deduplicated: List[Dict[str, Any]] = []
        for candidate in filtered_results:
            normalized = (candidate.get("content") or "").strip().lower()
            if not normalized or normalized in seen_contents:
                continue
            seen_contents.add(normalized)
            deduplicated.append(candidate)

        # 6. Explicit reranking ONLY when configured via RERANKING_ENABLED=true
        if RerankerService.is_enabled() and len(deduplicated) > 1:
            rerank_pool = deduplicated[: max(top_k * 2, 10)]
            passages = [c["content"] for c in rerank_pool]
            rerank_scores = RerankerService.rerank(query, passages)
            for item, r_score in zip(rerank_pool, rerank_scores):
                vec_score = float(item.get("relevance_score", 0.0))
                item["vector_score"] = vec_score
                item["rerank_score"] = r_score
                item["relevance_score"] = round(0.35 * vec_score + 0.65 * r_score, 4)
            rerank_pool.sort(key=lambda c: float(c.get("relevance_score", 0.0)), reverse=True)
            deduplicated = rerank_pool

        results = deduplicated[:top_k]
        logger.info(f"Retrieved {len(results)} chunks for query context.")
        return results
