import io
from unittest.mock import patch
from fastapi import status
from app.core.config import settings
from app.core.security import create_access_token
from app.models.document import DocumentChunk
from app.services.embedding_service import EmbeddingService
from app.services.vector_service import VectorService


def _register_and_login(client, name: str, email: str, password: str) -> dict:
    reg = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert reg.status_code == status.HTTP_201_CREATED
    login = client.post(
        "/api/v1/auth/login",
        json={"username": email, "password": password},
    )
    assert login.status_code == status.HTTP_200_OK
    return {
        "user": reg.json(),
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def test_failed_processing_status_not_marked_ready(client, monkeypatch):
    """When embedding fails (missing GEMINI_API_KEY), document must have status Failed, never Ready."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    EmbeddingService._client = None

    user_a = _register_and_login(client, "Alice", "alice_fail@example.com", "StrongPass123")
    res = client.post(
        "/api/v1/documents",
        headers=user_a["headers"],
        files={"file": ("fail_doc.txt", io.BytesIO(b"Sample text content"), "text/plain")},
    )
    assert res.status_code == status.HTTP_201_CREATED
    data = res.json()
    assert data["status"] == "Failed"
    assert data["error_message"] is not None
    assert "GEMINI_API_KEY" in data["error_message"]

    failed_jobs = [j for j in data["jobs"] if j["status"] == "Failed"]
    assert len(failed_jobs) == 1
    assert failed_jobs[0]["stage"] == "Embedding"
    assert failed_jobs[0]["error_message"]

    # List endpoint must also reflect Failed status and error_message
    list_res = client.get("/api/v1/documents", headers=user_a["headers"])
    assert list_res.status_code == status.HTTP_200_OK
    assert list_res.json()[0]["status"] == "Failed"
    assert list_res.json()[0]["error_message"] is not None


def test_auth_rejects_unknown_users_and_no_password_bypass(client):
    """Login must not auto-provision unknown users or bypass passwords for special emails."""
    res_unknown = client.post(
        "/api/v1/auth/login",
        json={"username": "stranger@example.com", "password": "anypassword"},
    )
    assert res_unknown.status_code == status.HTTP_401_UNAUTHORIZED

    # Register admin@iris.ai and verify wrong password is rejected
    _register_and_login(client, "Admin", "admin@iris.ai", "RealAdminPass123")
    res_bad = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@iris.ai", "password": "WrongPassword999"},
    )
    assert res_bad.status_code == status.HTTP_401_UNAUTHORIZED

    # Token for non-existent user must not auto-provision user
    orphan_token = create_access_token(subject="ghost@example.com")
    res_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {orphan_token}"},
    )
    assert res_me.status_code == status.HTTP_401_UNAUTHORIZED


def test_multi_user_isolation_across_documents_and_chat(client, monkeypatch):
    """Verifies strict isolation for documents, conversations, messages, and selected_document_ids."""
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [[0.1] * 768 for _ in texts]),
    )
    monkeypatch.setattr(
        EmbeddingService,
        "embed_text",
        classmethod(lambda cls, text: [0.1] * 768),
    )

    user_a = _register_and_login(client, "User One", "u1@example.com", "PassOne123")
    user_b = _register_and_login(client, "User Two", "u2@example.com", "PassTwo123")

    doc_res = client.post(
        "/api/v1/documents",
        headers=user_a["headers"],
        files={"file": ("secret_a.txt", io.BytesIO(b"Top secret alpha project."), "text/plain")},
    )
    assert doc_res.status_code == status.HTTP_201_CREATED
    doc_a_id = doc_res.json()["id"]

    # User B cannot see User A's doc in list, detail, retry, or delete
    assert client.get("/api/v1/documents", headers=user_b["headers"]).json() == []
    assert client.get(f"/api/v1/documents/{doc_a_id}", headers=user_b["headers"]).status_code == 404
    assert client.post(f"/api/v1/documents/{doc_a_id}/retry", headers=user_b["headers"]).status_code == 404
    assert client.delete(f"/api/v1/documents/{doc_a_id}", headers=user_b["headers"]).status_code == 404

    # User A creates conversation
    conv_a = client.post(
        "/api/v1/chat/conversations",
        headers=user_a["headers"],
        json={"title": "A Private Thread"},
    ).json()
    conv_a_id = conv_a["id"]

    # User B creates own conversation
    conv_b = client.post(
        "/api/v1/chat/conversations",
        headers=user_b["headers"],
        json={"title": "B Thread"},
    ).json()
    conv_b_id = conv_b["id"]

    # User B cannot access User A's conversation
    assert client.get(f"/api/v1/chat/conversations/{conv_a_id}/messages", headers=user_b["headers"]).status_code == 404
    assert client.patch(
        f"/api/v1/chat/conversations/{conv_a_id}",
        headers=user_b["headers"],
        json={"title": "Hijacked"},
    ).status_code == 404
    assert client.delete(f"/api/v1/chat/conversations/{conv_a_id}", headers=user_b["headers"]).status_code == 404
    assert client.post(
        f"/api/v1/chat/conversations/{conv_a_id}/messages",
        headers=user_b["headers"],
        json={"content": "Steal info"},
    ).status_code == 404

    # User B cannot target User A's document ID in User B's own conversation
    cross_doc_res = client.post(
        f"/api/v1/chat/conversations/{conv_b_id}/messages",
        headers=user_b["headers"],
        json={"content": "What is alpha project?", "selected_document_ids": [doc_a_id]},
    )
    assert cross_doc_res.status_code == status.HTTP_404_NOT_FOUND


def test_health_endpoint_accuracy(client, monkeypatch):
    """Health endpoint must not crash, must report accurate statuses, and must not report healthy when deps fail."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    res_degraded = client.get("/api/v1/health")
    assert res_degraded.status_code == status.HTTP_200_OK
    body = res_degraded.json()
    assert body["status"] == "degraded"
    assert body["database"] == "connected"
    assert body["vector_database"] == "connected"
    assert "unavailable" in body["embedding_provider"]
    assert "unavailable" in body["generation_provider"]
    assert "reranking_enabled" in body["config"]

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key-present")
    res_healthy = client.get("/api/v1/health")
    assert res_healthy.status_code == status.HTTP_200_OK
    assert res_healthy.json()["status"] == "healthy"

    with patch.object(
        VectorService,
        "health_check",
        return_value={"status": "unavailable: simulated outage"},
    ):
        res_unhealthy = client.get("/api/v1/health")
        assert res_unhealthy.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
        assert res_unhealthy.json()["status"] == "unhealthy"


def test_transaction_rollback_and_vector_cleanup_on_indexing_failure(client, db_session, monkeypatch):
    """If SQL chunk persistence fails after vector upsert, vectors must be cleaned up and doc marked Failed."""
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [[0.2] * 768 for _ in texts]),
    )
    user_a = _register_and_login(client, "TxUser", "tx@example.com", "TxPass123")

    with patch.object(db_session, "commit", side_effect=[None, None, None, None, None, None, None, None, RuntimeError("DB failure")]):
        # Easier/cleaner: mock ChunkingService or VectorService.upsert_chunks vs DB add failure
        pass

    # Simulate failure inside SQL chunk commit by patching DocumentChunk.__init__
    with patch("app.services.document_service.DocumentChunk", side_effect=RuntimeError("Simulated SQL failure")):
        res = client.post(
            "/api/v1/documents",
            headers=user_a["headers"],
            files={"file": ("tx_fail.txt", io.BytesIO(b"Rollback test text"), "text/plain")},
        )
    assert res.status_code == status.HTTP_201_CREATED
    data = res.json()
    assert data["status"] == "Failed"
    assert "Simulated SQL failure" in data["error_message"]

    # Ensure zero vectors and zero SQL chunks remain for this failed doc
    chunks = db_session.query(DocumentChunk).filter(DocumentChunk.document_id == data["id"]).all()
    assert chunks == []
    col = VectorService.get_collection()
    vec_res = col.get(where={"document_id": data["id"]})
    assert vec_res["ids"] == []


def test_invalid_ids_and_retry_endpoint(client, monkeypatch):
    """Invalid IDs return 422, missing IDs return 404, and retry works once dependency recovers."""
    assert client.get("/api/v1/documents/0").status_code == status.HTTP_401_UNAUTHORIZED

    user_a = _register_and_login(client, "RetryUser", "retry@example.com", "RetryPass123")
    assert client.get("/api/v1/documents/0", headers=user_a["headers"]).status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
    assert client.get("/api/v1/documents/99999", headers=user_a["headers"]).status_code == status.HTTP_404_NOT_FOUND
    assert client.get("/api/v1/chat/conversations/0/messages", headers=user_a["headers"]).status_code == status.HTTP_422_UNPROCESSABLE_ENTITY

    # Upload while GEMINI_API_KEY is missing -> Failed
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    EmbeddingService._client = None
    res_fail = client.post(
        "/api/v1/documents",
        headers=user_a["headers"],
        files={"file": ("retry_me.txt", io.BytesIO(b"Retry pipeline test"), "text/plain")},
    )
    doc_id = res_fail.json()["id"]
    assert res_fail.json()["status"] == "Failed"

    # Now restore embedding provider and retry
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [[0.3] * 768 for _ in texts]),
    )
    res_retry = client.post(f"/api/v1/documents/{doc_id}/retry", headers=user_a["headers"])
    assert res_retry.status_code == status.HTTP_200_OK
    assert res_retry.json()["status"] == "Ready"
    assert res_retry.json()["error_message"] is None
