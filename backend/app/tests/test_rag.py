import hashlib
import io
from unittest.mock import MagicMock, patch
from fastapi import status
import pytest
from app.core.config import settings
from app.services.embedding_service import EmbeddingService
from app.services.retrieval_service import RetrievalService


def _deterministic_embedding(text: str, dim: int = 768) -> list[float]:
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


@pytest.fixture(autouse=True)
def mock_embeddings(monkeypatch):
    monkeypatch.setattr(
        EmbeddingService,
        "embed_text",
        classmethod(lambda cls, text: _deterministic_embedding(text)),
    )
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [_deterministic_embedding(t) for t in texts]),
    )


@pytest.fixture
def auth_user_a(client):
    """Creates User A and returns login headers and actual user ID."""
    payload = {"name": "User A", "email": "a@example.com", "password": "passwordA"}
    reg = client.post("/api/v1/auth/register", json=payload)
    login = client.post(
        "/api/v1/auth/login",
        data={"username": payload["email"], "password": payload["password"]},
    )
    return {
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
        "id": reg.json()["id"],
    }


@pytest.fixture
def auth_user_b(client):
    """Creates User B and returns login headers and actual user ID."""
    payload = {"name": "User B", "email": "b@example.com", "password": "passwordB"}
    reg = client.post("/api/v1/auth/register", json=payload)
    login = client.post(
        "/api/v1/auth/login",
        data={"username": payload["email"], "password": payload["password"]},
    )
    return {
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
        "id": reg.json()["id"],
    }


def test_rag_end_to_end_retrieval(client, auth_user_a, db_session):
    """Tests the full RAG pipeline: upload, parse, chunk, embed, and retrieve."""
    file_content = b"The capital of France is Paris. Paris is a major European city and a global center for art and fashion."
    res = client.post(
        "/api/v1/documents",
        headers=auth_user_a["headers"],
        files={"file": ("france.txt", io.BytesIO(file_content), "text/plain")},
    )
    assert res.status_code == status.HTTP_201_CREATED
    doc_id = res.json()["id"]

    results = RetrievalService.retrieve_context(
        user_id=auth_user_a["id"],
        query="What is the capital of France?",
        selected_doc_ids=[doc_id],
        top_k=3,
        similarity_threshold=0.2,
        db=db_session,
    )

    assert len(results) > 0
    assert "Paris" in results[0]["content"]
    assert results[0]["document_id"] == doc_id
    assert results[0]["relevance_score"] > 0.2


def test_rag_tenant_isolation(client, auth_user_a, auth_user_b, db_session):
    """Tests that User B cannot retrieve chunks belonging to User A's documents."""
    file_content = b"The secret password is 'Antigravity99'."
    res = client.post(
        "/api/v1/documents",
        headers=auth_user_a["headers"],
        files={"file": ("secret.txt", io.BytesIO(file_content), "text/plain")},
    )
    doc_a_id = res.json()["id"]

    # User B queries with no selected docs
    results = RetrievalService.retrieve_context(
        user_id=auth_user_b["id"],
        query="What is the secret password?",
        selected_doc_ids=None,
        top_k=3,
        similarity_threshold=0.1,
        db=db_session,
    )
    assert len(results) == 0

    # User B queries explicitly targeting User A's doc ID
    results_targeted = RetrievalService.retrieve_context(
        user_id=auth_user_b["id"],
        query="What is the secret password?",
        selected_doc_ids=[doc_a_id],
        top_k=3,
        similarity_threshold=0.1,
        db=db_session,
    )
    assert len(results_targeted) == 0


def test_rag_document_scoping_filter(client, auth_user_a, db_session):
    """Tests that RAG queries can be restricted to specific document subsets."""
    client.post(
        "/api/v1/documents",
        headers=auth_user_a["headers"],
        files={"file": ("germany.txt", io.BytesIO(b"Berlin is the capital of Germany."), "text/plain")},
    )

    res_b = client.post(
        "/api/v1/documents",
        headers=auth_user_a["headers"],
        files={"file": ("italy.txt", io.BytesIO(b"Rome is the capital of Italy."), "text/plain")},
    )
    doc_b_id = res_b.json()["id"]

    results = RetrievalService.retrieve_context(
        user_id=auth_user_a["id"],
        query="Where is the capital of Germany or Italy?",
        selected_doc_ids=[doc_b_id],
        top_k=5,
        similarity_threshold=0.1,
        db=db_session,
    )

    assert len(results) > 0
    assert all(c["document_id"] == doc_b_id for c in results)
    assert any("Rome" in c["content"] for c in results)
    assert not any("Berlin" in c["content"] for c in results)


def test_rag_similarity_threshold_filtering(client, auth_user_a, db_session):
    """Tests that low relevance candidates are filtered out by high thresholds."""
    client.post(
        "/api/v1/documents",
        headers=auth_user_a["headers"],
        files={
            "file": (
                "ai.txt",
                io.BytesIO(b"Artificial Intelligence is transforming software development."),
                "text/plain",
            )
        },
    )

    results = RetrievalService.retrieve_context(
        user_id=auth_user_a["id"],
        query="How do you make chocolate cookies?",
        selected_doc_ids=None,
        top_k=5,
        similarity_threshold=0.99,
        db=db_session,
    )

    assert len(results) == 0


def test_create_and_manage_conversations(client, auth_user_a):
    """Tests conversation thread lifecycle CRUD operations."""
    response = client.post(
        "/api/v1/chat/conversations",
        headers=auth_user_a["headers"],
        json={"title": "Test Chat"},
    )
    assert response.status_code == status.HTTP_201_CREATED
    conv_id = response.json()["id"]
    assert response.json()["title"] == "Test Chat"

    list_res = client.get("/api/v1/chat/conversations", headers=auth_user_a["headers"])
    assert list_res.status_code == status.HTTP_200_OK
    assert len(list_res.json()) >= 1
    assert list_res.json()[0]["id"] == conv_id

    rename_res = client.patch(
        f"/api/v1/chat/conversations/{conv_id}",
        headers=auth_user_a["headers"],
        json={"title": "Renamed Chat"},
    )
    assert rename_res.status_code == status.HTTP_200_OK
    assert rename_res.json()["title"] == "Renamed Chat"

    del_res = client.delete(
        f"/api/v1/chat/conversations/{conv_id}", headers=auth_user_a["headers"]
    )
    assert del_res.status_code == status.HTTP_204_NO_CONTENT

    list_res_empty = client.get("/api/v1/chat/conversations", headers=auth_user_a["headers"])
    assert not any(c["id"] == conv_id for c in list_res_empty.json())


@patch("httpx.post")
def test_submit_question_grounded_qa(mock_post, client, auth_user_a, monkeypatch):
    """Tests query submission, mocking Gemini REST API calls, and parses citations."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_gemini_api_key")

    file_content = b"The capital of France is Paris."
    res_upload = client.post(
        "/api/v1/documents",
        headers=auth_user_a["headers"],
        files={"file": ("france.txt", io.BytesIO(file_content), "text/plain")},
    )
    doc_id = res_upload.json()["id"]

    res_conv = client.post(
        "/api/v1/chat/conversations",
        headers=auth_user_a["headers"],
        json={"title": "France Chat"},
    )
    conv_id = res_conv.json()["id"]

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": "Based on documents, Paris is the capital of France [Doc-0]."
                        }
                    ]
                }
            }
        ]
    }
    mock_post.return_value = mock_response

    res_msg = client.post(
        f"/api/v1/chat/conversations/{conv_id}/messages",
        headers=auth_user_a["headers"],
        json={
            "content": "What is the capital of France?",
            "selected_document_ids": [doc_id],
        },
    )

    assert res_msg.status_code == status.HTTP_201_CREATED
    data = res_msg.json()
    assert "Paris is the capital of France" in data["content"]
    assert len(data["sources"]) == 1
    assert data["sources"][0]["document_id"] == doc_id
    assert "capital of France is Paris" in data["sources"][0]["supporting_excerpt"]
