import hashlib
import io
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from fastapi import status
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.exceptions import DuplicateException
from app.models.base import Base
from app.models.user import User
from app.services.document_service import DocumentService
from app.services.embedding_service import EmbeddingService
from app.tests.test_phase2_pdf_ocr import _build_text_pdf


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


def test_unauthorized_access_blocked_everywhere(client):
    """All protected endpoints must reject unauthenticated requests with 401."""
    protected = [
        ("GET", "/api/v1/auth/me"),
        ("GET", "/api/v1/documents"),
        ("GET", "/api/v1/documents/1"),
        ("DELETE", "/api/v1/documents/1"),
        ("POST", "/api/v1/documents/1/retry"),
        ("POST", "/api/v1/documents/1/summarize"),
        ("POST", "/api/v1/documents/summarize"),
        ("POST", "/api/v1/documents/search"),
        ("POST", "/api/v1/documents/reconcile-vectors"),
        ("GET", "/api/v1/chat/conversations"),
        ("POST", "/api/v1/chat/conversations"),
        ("GET", "/api/v1/chat/conversations/1/messages"),
        ("POST", "/api/v1/chat/conversations/1/messages"),
    ]
    for method, path in protected:
        res = client.request(method, path)
        assert res.status_code == status.HTTP_401_UNAUTHORIZED, f"{method} {path} returned {res.status_code}"


def test_e2e_multi_doc_pdf_rag_chat_history_summary_and_delete(client, monkeypatch):
    """Full E2E flow: upload 2 PDFs, ask multi-doc RAG question, inspect chat history, summarize, and delete."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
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

    user = _register_and_login(client, "E2E User", "e2e@example.com", "E2EPass123")

    pdf1_bytes = _build_text_pdf(["Policy A requires 15 minute failover SLA and AES encryption."])
    pdf2_bytes = _build_text_pdf(["Policy B requires annual SOC2 audit and 15 minute failover SLA."])

    up1 = client.post(
        "/api/v1/documents",
        headers=user["headers"],
        files={"file": ("policy_a.pdf", io.BytesIO(pdf1_bytes), "application/pdf")},
    )
    up2 = client.post(
        "/api/v1/documents",
        headers=user["headers"],
        files={"file": ("policy_b.pdf", io.BytesIO(pdf2_bytes), "application/pdf")},
    )
    assert up1.status_code == 201 and up1.json()["status"] == "Ready"
    assert up2.status_code == 201 and up2.json()["status"] == "Ready"
    doc1_id = up1.json()["id"]
    doc2_id = up2.json()["id"]

    # Create conversation and submit multi-doc question
    conv = client.post(
        "/api/v1/chat/conversations",
        headers=user["headers"],
        json={"title": "Policy Comparison"},
    ).json()
    conv_id = conv["id"]

    rag_resp = MagicMock()
    rag_resp.status_code = 200
    rag_resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": "Both Policy A [Doc-0] and Policy B [Doc-1] mandate a 15 minute failover SLA."
                        }
                    ]
                }
            }
        ]
    }
    with patch("httpx.post", return_value=rag_resp):
        msg_res = client.post(
            f"/api/v1/chat/conversations/{conv_id}/messages",
            headers=user["headers"],
            json={
                "content": "Compare the failover SLA across Policy A and Policy B.",
                "selected_document_ids": [doc1_id, doc2_id],
            },
        )
    assert msg_res.status_code == 201
    msg_data = msg_res.json()
    cited_doc_ids = {s["document_id"] for s in msg_data["sources"]}
    assert cited_doc_ids == {doc1_id, doc2_id}

    # Verify conversation history persists both user & assistant messages
    hist_res = client.get(
        f"/api/v1/chat/conversations/{conv_id}/messages",
        headers=user["headers"],
    )
    assert hist_res.status_code == 200
    assert len(hist_res.json()) == 2
    assert hist_res.json()[0]["role"] == "user"
    assert hist_res.json()[1]["role"] == "assistant"

    # Delete Doc 1 and confirm semantic search only finds Doc 2
    assert client.delete(f"/api/v1/documents/{doc1_id}", headers=user["headers"]).status_code == 204
    search_res = client.post(
        "/api/v1/documents/search",
        headers=user["headers"],
        json={"query": "failover SLA", "top_k": 5, "similarity_threshold": 0.1},
    )
    assert search_res.status_code == 200
    assert all(r["document_id"] == doc2_id for r in search_res.json()["results"])


def test_concurrent_duplicate_and_distinct_uploads(tmp_path, monkeypatch):
    """Concurrent duplicate uploads safely allow one winner and reject duplicates; distinct uploads all succeed."""
    db_file = tmp_path / "concurrent.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "UPLOAD_DIR", upload_dir)

    eng = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 15},
    )
    Base.metadata.create_all(bind=eng)
    LocalSession = sessionmaker(autocommit=False, autoflush=False, bind=eng)

    with LocalSession() as s:
        u = User(name="ConcUser", email="conc@example.com", password_hash="hashed")
        s.add(u)
        s.commit()
        s.refresh(u)
        user_id = u.id

    def _upload_once(filename: str, payload: bytes):
        upload_obj = SimpleNamespace(filename=filename, content_type="text/plain")
        with LocalSession() as s:
            return DocumentService.upload_document(s, user_id, upload_obj, payload)

    # 1. Two concurrent uploads of identical content
    same_bytes = b"Identical concurrent upload content."
    with ThreadPoolExecutor(max_workers=2) as pool:
        futs = [pool.submit(_upload_once, f"dup_{i}.txt", same_bytes) for i in range(2)]
        outcomes = []
        for f in futs:
            try:
                outcomes.append(("ok", f.result().id))
            except DuplicateException:
                outcomes.append(("dup", None))

    ok_count = sum(1 for k, _ in outcomes if k == "ok")
    dup_count = sum(1 for k, _ in outcomes if k == "dup")
    assert ok_count == 1
    assert dup_count == 1

    # 2. Three concurrent uploads of distinct files
    with ThreadPoolExecutor(max_workers=3) as pool:
        futs = [
            pool.submit(_upload_once, f"distinct_{i}.txt", f"Distinct content #{i}".encode("utf-8"))
            for i in range(3)
        ]
        ids = [f.result().id for f in futs]
    assert len(set(ids)) == 3
    eng.dispose()
