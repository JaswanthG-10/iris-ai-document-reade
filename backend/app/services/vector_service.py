import logging
import threading
import time
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import ProcessingException
from app.models.document import Document, DocumentChunk

logger = logging.getLogger("documind")


class VectorService:
    """Singleton service interfacing with ChromaDB persistent vector storage."""

    _client = None
    _collection = None
    _count_cache: tuple[int, float, int] | None = None  # (collection_obj_id, expires_at, count)
    _COUNT_CACHE_TTL = 5.0
    _lock = threading.RLock()
    COLLECTION_NAME = "documind_chunks"

    @classmethod
    def get_client(cls):
        """Lazy-loads remote ChromaDB HttpClient (when CHROMA_HOST is set) or local PersistentClient."""
        if cls._client is None:
            with cls._lock:
                if cls._client is None:
                    try:
                        import chromadb  # Lazy import cuts ~7s cold startup latency

                        if settings.CHROMA_HOST and settings.CHROMA_HOST.strip():
                            logger.info(
                                f"Connecting to remote ChromaDB server {settings.CHROMA_HOST}:{settings.CHROMA_PORT}..."
                            )
                            cls._client = chromadb.HttpClient(
                                host=settings.CHROMA_HOST.strip(),
                                port=settings.CHROMA_PORT,
                                ssl=settings.CHROMA_SSL,
                            )
                        else:
                            logger.info(
                                f"Initializing local ChromaDB PersistentClient at '{settings.CHROMA_PERSIST_DIR}'..."
                            )
                            cls._client = chromadb.PersistentClient(path=settings.CHROMA_PERSIST_DIR)
                    except Exception as e:
                        logger.error(f"Failed to initialize ChromaDB: {str(e)}", exc_info=True)
                        raise ProcessingException(f"Vector database initialization failed: {str(e)}")
        return cls._client

    @classmethod
    def get_collection(cls):
        """Retrieves or creates the chunks vector collection."""
        if cls._collection is None:
            with cls._lock:
                if cls._collection is None:
                    client = cls.get_client()
                    try:
                        cls._collection = client.get_or_create_collection(
                            name=cls.COLLECTION_NAME,
                            metadata={"hnsw:space": "cosine"},
                        )
                    except Exception as e:
                        logger.error(f"Failed to retrieve vector collection: {str(e)}")
                        raise ProcessingException(f"Vector collection retrieval failed: {str(e)}")
        return cls._collection

    @classmethod
    def upsert_chunks(
        cls,
        user_id: int,
        document_id: int,
        chunks: List[Dict[str, Any]],
        embeddings: List[List[float]],
    ):
        """Indexes unique chunks and validated vectors with complete metadata into ChromaDB."""
        if not chunks:
            return
        if len(chunks) != len(embeddings):
            raise ProcessingException(
                f"Vector upsert mismatch: {len(chunks)} chunks vs {len(embeddings)} embeddings."
            )

        expected_dim = settings.EMBEDDING_DIMENSIONALITY
        seen_ids = set()
        ids: List[str] = []
        documents: List[str] = []
        valid_embeddings: List[List[float]] = []
        metadatas: List[Dict[str, Any]] = []

        for chunk, emb in zip(chunks, embeddings):
            v_id = chunk["vector_id"]
            if v_id in seen_ids:
                continue
            if len(emb) != expected_dim:
                raise ProcessingException(
                    f"Vector dimension mismatch for {v_id}: expected {expected_dim}, got {len(emb)}."
                )
            seen_ids.add(v_id)
            ids.append(v_id)
            documents.append(chunk["content"])
            valid_embeddings.append(emb)
            metadatas.append(
                {
                    "user_id": int(user_id),
                    "document_id": int(document_id),
                    "page_number": int(chunk["page_number"])
                    if chunk["page_number"] is not None
                    else -1,
                    "chunk_id": v_id,
                    "chunk_index": int(chunk.get("chunk_index", 0)),
                    "embedding_model": str(
                        chunk.get("embedding_model") or settings.GEMINI_EMBEDDING_MODEL
                    ),
                }
            )

        collection = cls.get_collection()
        try:
            with cls._lock:
                collection.upsert(
                    ids=ids,
                    embeddings=valid_embeddings,
                    documents=documents,
                    metadatas=metadatas,
                )
                cls._count_cache = None
            logger.info(
                f"Successfully upserted {len(ids)} vectors to ChromaDB for document {document_id}."
            )
        except Exception as e:
            logger.error(f"Failed inserting vectors to ChromaDB: {str(e)}", exc_info=True)
            raise ProcessingException(f"Vector database write failed: {str(e)}")

    @classmethod
    def query_chunks(
        cls,
        user_id: int,
        query_embedding: List[float],
        selected_doc_ids: Optional[List[int]] = None,
        top_k: int = 10,
    ) -> List[Dict[str, Any]]:
        """Queries vector index, strictly enforcing multi-tenant user filters."""
        if not query_embedding:
            return []

        collection = cls.get_collection()
        try:
            if selected_doc_ids:
                if len(selected_doc_ids) == 1:
                    where_filter: Dict[str, Any] = {
                        "$and": [
                            {"user_id": int(user_id)},
                            {"document_id": int(selected_doc_ids[0])},
                        ]
                    }
                else:
                    where_filter = {
                        "$and": [
                            {"user_id": int(user_id)},
                            {"document_id": {"$in": [int(d) for d in selected_doc_ids]}},
                        ]
                    }
            else:
                where_filter = {"user_id": int(user_id)}

            now = time.monotonic()
            cached = cls._count_cache
            if cached is not None and cached[0] == id(collection) and cached[1] > now:
                total_in_collection = cached[2]
            else:
                total_in_collection = collection.count()
                cls._count_cache = (id(collection), now + cls._COUNT_CACHE_TTL, total_in_collection)
            if total_in_collection == 0:
                return []

            n_results = min(max(1, top_k), total_in_collection)
            results = collection.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where=where_filter,
            )

            formatted_results = []
            if not results or not results["ids"] or not results["ids"][0]:
                return []

            ids = results["ids"][0]
            distances = results["distances"][0] if results["distances"] else [0.0] * len(ids)
            documents = results["documents"][0]
            metadatas = results["metadatas"][0]

            for idx in range(len(ids)):
                meta = metadatas[idx] or {}
                if meta.get("user_id") != user_id:
                    continue
                distance = float(distances[idx])
                similarity_score = max(0.0, min(1.0, 1.0 - distance))
                raw_page = meta.get("page_number", -1)

                formatted_results.append(
                    {
                        "vector_id": ids[idx],
                        "chunk_id": meta.get("chunk_id") or ids[idx],
                        "chunk_index": meta.get("chunk_index"),
                        "content": documents[idx],
                        "document_id": meta["document_id"],
                        "page_number": raw_page if raw_page != -1 else None,
                        "relevance_score": similarity_score,
                    }
                )

            return formatted_results
        except Exception as e:
            logger.error(f"Failed querying vectors from ChromaDB: {str(e)}", exc_info=True)
            raise ProcessingException(f"Vector database query failed: {str(e)}")

    @classmethod
    def delete_document_vectors(cls, user_id: int, document_id: int) -> int:
        """Purges all vector index entries belonging to a document and verifies removal."""
        collection = cls.get_collection()
        where_filter = {
            "$and": [
                {"user_id": int(user_id)},
                {"document_id": int(document_id)},
            ]
        }
        try:
            with cls._lock:
                existing = collection.get(where=where_filter)
                existing_ids = existing.get("ids") or []
                if not existing_ids:
                    return 0

                collection.delete(where=where_filter)
                cls._count_cache = None

                # Verify removal; if partial leftovers remain, delete explicitly by IDs
                remaining = collection.get(where=where_filter)
                remaining_ids = remaining.get("ids") or []
                if remaining_ids:
                    collection.delete(ids=remaining_ids)
                    verify = collection.get(where=where_filter)
                    if verify.get("ids"):
                        raise ProcessingException(
                            f"Partial vector deletion failure for document {document_id}: "
                            f"{len(verify['ids'])} vector(s) remained."
                        )

            logger.info(
                f"Purged {len(existing_ids)} vectors from ChromaDB for document {document_id}."
            )
            return len(existing_ids)
        except ProcessingException:
            raise
        except Exception as e:
            logger.error(f"Failed deleting vectors from ChromaDB: {str(e)}")
            raise ProcessingException(f"Vector database delete failed: {str(e)}")

    @classmethod
    def reconcile_orphans(cls, db: Session, user_id: Optional[int] = None) -> Dict[str, Any]:
        """Detects and deletes orphaned vectors whose Document or DocumentChunk no longer exists in SQL."""
        collection = cls.get_collection()
        where_filter = {"user_id": int(user_id)} if user_id is not None else None
        snapshot = collection.get(where=where_filter) if where_filter else collection.get()

        vec_ids = snapshot.get("ids") or []
        metadatas = snapshot.get("metadatas") or []

        doc_query = db.query(Document.id, Document.user_id, Document.status)
        chunk_query = db.query(DocumentChunk.vector_id, DocumentChunk.document_id, DocumentChunk.user_id)
        if user_id is not None:
            doc_query = doc_query.filter(Document.user_id == user_id)
            chunk_query = chunk_query.filter(DocumentChunk.user_id == user_id)

        valid_docs = {(row[0], row[1]): row[2] for row in doc_query.all()}
        valid_chunk_vectors = {row[0] for row in chunk_query.all()}

        orphan_ids: List[str] = []
        for vid, meta in zip(vec_ids, metadatas):
            meta = meta or {}
            doc_id = meta.get("document_id")
            owner_id = meta.get("user_id")
            doc_status = valid_docs.get((doc_id, owner_id))
            if doc_status != "Ready" or vid not in valid_chunk_vectors:
                orphan_ids.append(vid)

        if orphan_ids:
            with cls._lock:
                collection.delete(ids=orphan_ids)
                cls._count_cache = None
            logger.info(f"Reconciled and deleted {len(orphan_ids)} orphaned vector(s) from ChromaDB.")

        return {
            "scanned_vectors": len(vec_ids),
            "orphans_removed": len(orphan_ids),
            "orphan_ids": orphan_ids,
        }

    @classmethod
    def health_check(cls, include_count: bool = True) -> dict:
        """Checks ChromaDB client connectivity and collection availability."""
        try:
            client = cls.get_client()
            heartbeat = client.heartbeat()
            collection = cls.get_collection()
            payload = {
                "status": "connected",
                "heartbeat": heartbeat,
                "collection": cls.COLLECTION_NAME,
            }
            if include_count:
                payload["vector_count"] = collection.count()
            return payload
        except Exception as e:
            logger.error(f"ChromaDB health check failed: {str(e)}")
            return {
                "status": f"unavailable: {str(e)}",
                "collection": cls.COLLECTION_NAME,
            }
