import hashlib
import io
import json
from unittest.mock import MagicMock, patch
from fastapi import status
import pytest

from app.core.config import settings
from app.core.exceptions import ProcessingException
from app.services.embedding_service import EmbeddingService, RerankerService
from app.services.retrieval_service import RetrievalService
from app.services.vector_service import VectorService


def _keyword_embedding(text: str, dim: int = 768) -> list[float]:
    vec = [0.0] * dim
    tokens = [t.strip(".,!?\"'()").lower() for t in text.split() if t.strip()]
    if not tokens:
        vec[0] = 1.0
        return vec
    for tok in tokens:
        idx = int(hashlib.sha256(tok.encode("utf-8")).hexdigest(), 16) % dim
        vec[idx] += 1.0
    norm = sum(x * x for x in vec) ** 0.5
    return [x / norm for x in vec] if norm > 0 else vec


def _register_and_login(client, name: str, email: str, password: str) -> dict:
    reg = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert reg.status_code == 201
    login = client.post(
        "/api/v1/auth/login",
        json={"username": email, "password": password},
    )
    return {
        "user": reg.json(),
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def test_embedding_dimension_validation_and_rate_limit_retry(monkeypatch):
    """Validates embedding dimensions and retries transient 429 rate-limit errors."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(settings, "EMBEDDING_DIMENSIONALITY", 768)
    EmbeddingService._client = None

    # 1. Invalid dimension rejected
    bad_emb = MagicMock()
    bad_emb.values = [0.1] * 128
    bad_result = MagicMock()
    bad_result.embeddings = [bad_emb]

    mock_client = MagicMock()
    mock_client.models.embed_content.return_value = bad_result
    EmbeddingService._client = mock_client

    with pytest.raises(ProcessingException, match="dimension mismatch"):
        EmbeddingService.embed_text("hello world")

    # 2. Rate limit 429 retried and succeeds
    good_emb = MagicMock()
    good_emb.values = [0.25] * 768
    good_result = MagicMock()
    good_result.embeddings = [good_emb]

    mock_client.models.embed_content.reset_mock()
    mock_client.models.embed_content.side_effect = [
        RuntimeError("429 RESOURCE_EXHAUSTED"),
        good_result,
    ]
    with patch("time.sleep"):
        vec = EmbeddingService.embed_text("retry query")
    assert len(vec) == 768
    assert mock_client.models.embed_content.call_count == 2
    EmbeddingService._client = None


def test_vector_metadata_multi_doc_retrieval_and_real_scores(client, db_session, monkeypatch):
    """Multi-document questions retrieve balanced results across selected documents with real scores."""
    monkeypatch.setattr(
        EmbeddingService,
        "embed_text",
        classmethod(lambda cls, text: _keyword_embedding(text)),
    )
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [_keyword_embedding(t) for t in texts]),
    )
    monkeypatch.setattr(settings, "RERANKING_ENABLED", False)

    user = _register_and_login(client, "RagUser", "rag4@example.com", "RagPass123")

    res_a = client.post(
        "/api/v1/documents",
        headers=user["headers"],
        files={"file": ("alpha.txt", io.BytesIO(b"Alpha SLA guarantees 99.9% uptime and 15 minute recovery."), "text/plain")},
    )
    res_b = client.post(
        "/api/v1/documents",
        headers=user["headers"],
        files={"file": ("beta.txt", io.BytesIO(b"Beta SLA guarantees 99.5% uptime and 60 minute recovery."), "text/plain")},
    )
    doc_a = res_a.json()["id"]
    doc_b = res_b.json()["id"]

    # Verify stored ChromaDB metadata includes user_id, document_id, page_number, chunk_id
    col = VectorService.get_collection()
    stored = col.get(where={"document_id": doc_a})
    assert len(stored["ids"]) == 1
    meta = stored["metadatas"][0]
    assert meta["user_id"] == user["user"]["id"]
    assert meta["document_id"] == doc_a
    assert meta["page_number"] == 1
    assert meta["chunk_id"] == stored["ids"][0]

    # Multi-doc semantic search endpoint
    search_res = client.post(
        "/api/v1/documents/search",
        headers=user["headers"],
        json={
            "query": "SLA uptime recovery",
            "selected_document_ids": [doc_a, doc_b],
            "top_k": 5,
            "similarity_threshold": 0.1,
        },
    )
    assert search_res.status_code == 200
    s_data = search_res.json()
    assert s_data["reranked"] is False
    returned_doc_ids = {hit["document_id"] for hit in s_data["results"]}
    assert returned_doc_ids == {doc_a, doc_b}
    # Scores must be genuine similarity scores (< 1.0 unless identical vectors) and not fake 0.90 SQL fallback
    assert all(0.0 < hit["relevance_score"] <= 1.0 for hit in s_data["results"])


def test_reranker_explicitly_disabled_by_default_and_works_when_enabled(monkeypatch):
    """Reranker must not pretend to work when disabled; works cleanly when enabled."""
    monkeypatch.setattr(settings, "RERANKING_ENABLED", False)
    assert RerankerService.is_enabled() is False
    with pytest.raises(ProcessingException, match="explicitly disabled"):
        RerankerService.rerank("query", ["passage"])

    monkeypatch.setattr(settings, "RERANKING_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": json.dumps({"scores": [0.15, 0.92]})}]}}]
    }
    with patch("httpx.post", return_value=mock_resp):
        scores = RerankerService.rerank("cloud uptime", ["unrelated cooking", "cloud 99.9% uptime"])
    assert scores == [0.15, 0.92]


def test_document_deletion_purges_vectors_and_reconcile_cleans_orphans(client, db_session, monkeypatch):
    """Deleted documents are removed from ChromaDB, and reconcile cleans orphaned vectors."""
    monkeypatch.setattr(
        EmbeddingService,
        "embed_text",
        classmethod(lambda cls, text: _keyword_embedding(text)),
    )
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [_keyword_embedding(t) for t in texts]),
    )

    user = _register_and_login(client, "DelUser", "del4@example.com", "DelPass123")
    res = client.post(
        "/api/v1/documents",
        headers=user["headers"],
        files={"file": ("temp.txt", io.BytesIO(b"Confidential merger terms."), "text/plain")},
    )
    doc_id = res.json()["id"]

    # Delete document
    del_res = client.delete(f"/api/v1/documents/{doc_id}", headers=user["headers"])
    assert del_res.status_code == status.HTTP_204_NO_CONTENT

    # Verify vector store has zero hits for deleted doc
    hits = RetrievalService.retrieve_context(
        user_id=user["user"]["id"],
        query="merger terms",
        top_k=5,
        similarity_threshold=0.05,
        db=db_session,
    )
    assert hits == []

    # Inject an orphan vector manually into ChromaDB and run reconcile endpoint
    col = VectorService.get_collection()
    col.upsert(
        ids=["orphan_vec_1"],
        embeddings=[_keyword_embedding("orphan")],
        documents=["orphaned text"],
        metadatas=[{"user_id": user["user"]["id"], "document_id": 99999, "page_number": 1, "chunk_id": "orphan_vec_1"}],
    )
    rec_res = client.post("/api/v1/documents/reconcile-vectors", headers=user["headers"])
    assert rec_res.status_code == 200
    assert rec_res.json()["orphans_removed"] == 1
    assert "orphan_vec_1" in rec_res.json()["orphan_ids"]


def test_embedding_vs_generation_provider_failures_separated(client, monkeypatch):
    """Embedding failure vs generation failure are separated honestly without fake fallback answers."""
    user = _register_and_login(client, "SepUser", "sep4@example.com", "SepPass123")
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [_keyword_embedding(t) for t in texts]),
    )
    doc_id = client.post(
        "/api/v1/documents",
        headers=user["headers"],
        files={"file": ("facts.txt", io.BytesIO(b"The launch date is October 12."), "text/plain")},
    ).json()["id"]
    conv_id = client.post(
        "/api/v1/chat/conversations",
        headers=user["headers"],
        json={"title": "Provider Errors"},
    ).json()["id"]

    # 1. Embedding provider fails on query -> provider="embedding"
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    EmbeddingService._client = None
    res_emb_err = client.post(
        f"/api/v1/chat/conversations/{conv_id}/messages",
        headers=user["headers"],
        json={"content": "When is the launch date?", "selected_document_ids": [doc_id]},
    )
    assert res_emb_err.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert res_emb_err.json()["provider"] == "embedding"

    # 2. Embedding succeeds, Generation fails -> provider="generation" (no fake fallback!)
    monkeypatch.setattr(
        EmbeddingService,
        "embed_text",
        classmethod(lambda cls, text: _keyword_embedding(text)),
    )
    res_gen_err = client.post(
        f"/api/v1/chat/conversations/{conv_id}/messages",
        headers=user["headers"],
        json={"content": "When is the launch date?", "selected_document_ids": [doc_id]},
    )
    assert res_gen_err.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert res_gen_err.json()["provider"] == "generation"
