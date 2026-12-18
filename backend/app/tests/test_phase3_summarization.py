import io
import json
import re
from unittest.mock import MagicMock, patch
from fastapi import status
import httpx

from app.core.config import settings
from app.models.document import DocumentChunk
from app.services.embedding_service import EmbeddingService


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


def _upload_text_doc(client, headers, filename: str, content: str, monkeypatch) -> int:
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [[0.15] * 768 for _ in texts]),
    )
    res = client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": (filename, io.BytesIO(content.encode("utf-8")), "text/plain")},
    )
    assert res.status_code == 201
    assert res.json()["status"] == "Ready"
    return res.json()["id"]


def _gemini_json_response(obj: dict) -> MagicMock:
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": json.dumps(obj)}]}}]
    }
    return mock_resp


def test_short_document_hierarchical_summary_and_citations(client, db_session, monkeypatch):
    """Short document produces validated structured summary with real chunk/page citations."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
    user = _register_and_login(client, "SumUser", "sum@example.com", "SumPass123")
    doc_id = _upload_text_doc(
        client,
        user["headers"],
        "short_report.txt",
        "In 2026, Acme Corp achieved 99.95% uptime across EU clusters and signed the Paris SLA.",
        monkeypatch,
    )
    chunk = db_session.query(DocumentChunk).filter(DocumentChunk.document_id == doc_id).first()
    assert chunk is not None

    map_payload = {
        "batch_summary": "Acme Corp achieved 99.95% uptime in 2026 and signed the Paris SLA.",
        "key_facts": [
            {"fact": "Acme Corp achieved 99.95% uptime in EU clusters.", "chunk_id": chunk.id, "page_number": chunk.page_number}
        ],
        "topics": ["Infrastructure Uptime", "Paris SLA"],
        "entities": ["Acme Corp"],
        "dates": ["2026"],
        "decisions": ["Signed the Paris SLA"],
    }
    reduce_payload = {
        "executive_summary": "Acme Corp delivered 99.95% uptime across EU clusters in 2026 and finalized the Paris SLA.",
        "key_findings": [
            {"finding": "EU cluster uptime reached 99.95%.", "chunk_id": chunk.id, "page_number": chunk.page_number}
        ],
        "important_topics": ["Cloud Reliability", "Compliance"],
        "important_dates": ["2026"],
        "entities": ["Acme Corp"],
        "conclusions": "Operational targets for 2026 were met alongside SLA formalization.",
    }

    with patch("httpx.post", side_effect=[_gemini_json_response(map_payload), _gemini_json_response(reduce_payload)]):
        res = client.post(
            f"/api/v1/documents/{doc_id}/summarize",
            headers=user["headers"],
            json={"style": "Executive"},
        )

    assert res.status_code == status.HTTP_200_OK
    body = res.json()
    assert body["document_id"] == doc_id
    assert body["document_title"] == "short_report.txt"
    assert "99.95%" in body["executive_summary"]
    assert len(body["key_findings"]) == 1
    assert body["key_findings"][0]["supported"] is True
    assert body["key_findings"][0]["chunk_id"] == chunk.id
    assert body["key_findings"][0]["page_number"] == chunk.page_number
    assert len(body["citations"]) == 1
    assert body["citations"][0]["chunk_id"] == chunk.id
    assert body["unsupported_claims"] == []
    assert body["metadata"]["total_chunks"] == 1
    assert body["metadata"]["chunks_processed"] == 1
    assert body["metadata"]["coverage_ratio"] == 1.0
    assert body["metadata"]["quality_checks_passed"] is True


def test_long_document_batched_map_reduce_covers_all_chunks(client, db_session, monkeypatch):
    """Long document spanning >12 chunks processes ALL chunks in batches, not just top 5."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
    user = _register_and_login(client, "LongUser", "long@example.com", "LongPass123")

    # ~10,000+ chars -> creates >12 chunks (700 chars per chunk) across multiple virtual pages
    sections = []
    for i in range(1, 16):
        sections.append(
            f"Section {i}: Detailed engineering specification item {i}. " + ("Data payload verification. " * 25)
        )
    long_text = "\n\n".join(sections)
    doc_id = _upload_text_doc(client, user["headers"], "long_spec.txt", long_text, monkeypatch)

    chunks = (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == doc_id)
        .order_by(DocumentChunk.chunk_index.asc())
        .all()
    )
    assert len(chunks) > 10
    first_chunk = chunks[0]
    last_chunk = chunks[-1]

    seen_chunk_ids_in_prompts = set()

    def fake_gemini_post(url, json=None, params=None, timeout=None):
        prompt_text = json["contents"][0]["parts"][0]["text"]
        for match in re.findall(r"chunk_id=(\d+)", prompt_text):
            seen_chunk_ids_in_prompts.add(int(match))

        if "MAP stage" in prompt_text:
            cids = [int(m) for m in re.findall(r"chunk_id=(\d+)", prompt_text)]
            pages = [int(m) for m in re.findall(r"page=(\d+)", prompt_text)]
            return _gemini_json_response(
                {
                    "batch_summary": f"Summary covering chunks {cids[0]} to {cids[-1]}.",
                    "key_facts": [
                        {"fact": f"Fact from chunk {cids[-1]}", "chunk_id": cids[-1], "page_number": pages[-1]}
                    ],
                    "topics": ["Specifications"],
                    "entities": ["Iris Systems"],
                    "dates": [],
                    "decisions": [],
                }
            )
        if "merging intermediate MAP summaries" in prompt_text:
            return _gemini_json_response(
                {
                    "batch_summary": "Merged intermediate summary.",
                    "key_facts": [
                        {"fact": "Opening spec fact", "chunk_id": first_chunk.id, "page_number": first_chunk.page_number},
                        {"fact": "Closing spec fact", "chunk_id": last_chunk.id, "page_number": last_chunk.page_number},
                    ],
                    "topics": ["Specifications"],
                    "entities": ["Iris Systems"],
                    "dates": [],
                    "decisions": [],
                }
            )
        return _gemini_json_response(
            {
                "executive_summary": "Comprehensive synthesis spanning sections 1 through 15.",
                "key_findings": [
                    {"finding": "Initial specification verified.", "chunk_id": first_chunk.id, "page_number": first_chunk.page_number},
                    {"finding": "Final section specification verified.", "chunk_id": last_chunk.id, "page_number": last_chunk.page_number},
                ],
                "important_topics": ["Engineering Specifications"],
                "important_dates": [],
                "entities": ["Iris Systems"],
                "conclusions": "All 15 engineering sections were verified.",
            }
        )

    with patch("httpx.post", side_effect=fake_gemini_post):
        res = client.post(
            f"/api/v1/documents/{doc_id}/summarize",
            headers=user["headers"],
            json={"style": "Executive", "batch_chars": 2500},
        )

    assert res.status_code == status.HTTP_200_OK
    body = res.json()
    # Every single chunk from start to end must have been sent to MAP stage
    assert seen_chunk_ids_in_prompts == {c.id for c in chunks}
    assert body["metadata"]["batches_processed"] >= 3
    assert body["metadata"]["chunks_processed"] == len(chunks)
    assert any(c["chunk_id"] == last_chunk.id for c in body["citations"])


def test_citation_validation_rejects_fabricated_chunks_and_pages(client, db_session, monkeypatch):
    """Fabricated chunk IDs and out-of-range page citations must be flagged as unsupported."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
    user = _register_and_login(client, "CiteUser", "cite@example.com", "CitePass123")
    doc_id = _upload_text_doc(
        client,
        user["headers"],
        "single_page.txt",
        "Only page 1 exists with factual revenue of $10M.",
        monkeypatch,
    )
    chunk = db_session.query(DocumentChunk).filter(DocumentChunk.document_id == doc_id).first()

    map_payload = {
        "batch_summary": "Revenue is $10M on page 1.",
        "key_facts": [{"fact": "Revenue is $10M", "chunk_id": chunk.id, "page_number": 1}],
        "topics": ["Revenue"],
        "entities": [],
        "dates": [],
        "decisions": [],
    }
    reduce_payload = {
        "executive_summary": "Revenue reached $10M in the reporting period.",
        "key_findings": [
            {"finding": "Valid revenue claim.", "chunk_id": chunk.id, "page_number": 1},
            {"finding": "Fabricated chunk claim.", "chunk_id": 999999, "page_number": 1},
            {"finding": "Wrong page claim.", "chunk_id": chunk.id, "page_number": 99},
        ],
        "important_topics": ["Revenue"],
        "important_dates": [],
        "entities": [],
        "conclusions": "Summary validated.",
    }

    with patch("httpx.post", side_effect=[_gemini_json_response(map_payload), _gemini_json_response(reduce_payload)]):
        res = client.post(
            f"/api/v1/documents/{doc_id}/summarize",
            headers=user["headers"],
            json={"style": "Executive"},
        )

    assert res.status_code == 200
    body = res.json()
    assert len(body["citations"]) == 1
    assert body["citations"][0]["chunk_id"] == chunk.id
    assert len(body["unsupported_claims"]) == 2
    assert body["metadata"]["quality_checks_passed"] is False
    supported_flags = [f["supported"] for f in body["key_findings"]]
    assert supported_flags == [True, False, False]


def test_summarization_provider_failure_and_quality_checks_are_honest(client, db_session, monkeypatch):
    """Provider failures and empty/repetitive outputs must fail honestly, never return fake summaries."""
    user = _register_and_login(client, "ErrUser", "sumerr@example.com", "SumErr123")
    doc_id = _upload_text_doc(client, user["headers"], "doc.txt", "Genuine document content.", monkeypatch)

    # 1. Missing GEMINI_API_KEY -> 503 ProviderException
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    res_nokey = client.post(
        f"/api/v1/documents/{doc_id}/summarize",
        headers=user["headers"],
        json={"style": "Executive"},
    )
    assert res_nokey.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert "GEMINI_API_KEY" in res_nokey.json()["error"]

    # 2. Provider timeout -> 504 ProviderException
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
    monkeypatch.setattr(settings, "SUMMARIZATION_MAX_RETRIES", 0)
    with patch("httpx.post", side_effect=httpx.TimeoutException("Timed out")):
        res_timeout = client.post(
            f"/api/v1/documents/{doc_id}/summarize",
            headers=user["headers"],
            json={"style": "Executive"},
        )
    assert res_timeout.status_code == status.HTTP_504_GATEWAY_TIMEOUT

    # 3. Empty executive summary -> 422 ProcessingException
    chunk = db_session.query(DocumentChunk).filter(DocumentChunk.document_id == doc_id).first()
    with patch(
        "httpx.post",
        side_effect=[
            _gemini_json_response({"batch_summary": "ok", "key_facts": [{"fact": "x", "chunk_id": chunk.id, "page_number": 1}]}),
            _gemini_json_response({"executive_summary": "   ", "key_findings": [], "conclusions": "done"}),
        ],
    ):
        res_empty = client.post(
            f"/api/v1/documents/{doc_id}/summarize",
            headers=user["headers"],
            json={"style": "Executive"},
        )
    assert res_empty.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
    assert "empty" in res_empty.json()["error"].lower()


def test_summarization_user_isolation(client, monkeypatch):
    """User B cannot summarize User A's document."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "mocked_key")
    user_a = _register_and_login(client, "OwnerA", "ownera@example.com", "PassOwnerA1")
    user_b = _register_and_login(client, "OtherB", "otherb@example.com", "PassOtherB1")

    doc_id = _upload_text_doc(client, user_a["headers"], "private.txt", "Private financial plan.", monkeypatch)
    res = client.post(
        f"/api/v1/documents/{doc_id}/summarize",
        headers=user_b["headers"],
        json={"style": "Executive"},
    )
    assert res.status_code == status.HTTP_404_NOT_FOUND
