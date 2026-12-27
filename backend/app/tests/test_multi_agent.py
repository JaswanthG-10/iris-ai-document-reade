from __future__ import annotations

import hashlib
import io
import time
from typing import Any, Dict, Optional
from unittest.mock import patch

import pytest
from fastapi import status

from app.agents import (
    DocumentExtractionAgent,
    OCRAgent,
    ResearchAgent,
    VerificationAgent,
)
from app.agents.base import BaseAgent
from app.agents.orchestrator import OrchestratorAgent
from app.core.config import settings
from app.extractors.pdf_extractor import OCREngine
from app.models.document import DocumentChunk
from app.orchestration.router import build_execution_plan, classify_intent, route_task
from app.orchestration.state import create_workflow_state
from app.orchestration.workflow import workflow_manager
from app.schemas.agent_schemas import AgentResponse, Citation, DocumentContext
from app.schemas.workflow_schemas import WorkflowState
from app.services.embedding_service import EmbeddingService
from app.services.llm_provider import LLMProvider
from app.tests.test_phase2_pdf_ocr import _build_image_pdf_bytes


def _det_embedding(text: str, dim: int = 768) -> list[float]:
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


class MockLLMProvider(LLMProvider):
    """Deterministic fake LLM provider returning structured JSON tailored to each agent."""

    def __init__(self, json_handler=None) -> None:
        self._json_handler = json_handler
        self.calls: list[dict] = []

    @property
    def model_name(self) -> str:
        return "mock-gemini"

    def is_configured(self) -> bool:
        return True

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        temperature: float = 0.15,
        max_output_tokens: int = 1800,
        timeout_seconds: Optional[float] = None,
    ) -> str:
        self.calls.append({"system": system_prompt, "user": user_prompt})
        return "Mocked text response."

    def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        temperature: float = 0.1,
        max_output_tokens: int = 2048,
        timeout_seconds: Optional[float] = None,
    ) -> Dict[str, Any]:
        self.calls.append({"system": system_prompt, "user": user_prompt})
        if self._json_handler is not None:
            return self._json_handler(system_prompt, user_prompt)
        if "Summarization Agent" in system_prompt:
            return {
                "summary": "Executive synthesis grounded in [Sum-0].",
                "sections": [{"title": "Overview", "content": "Core findings [Sum-0].", "refs": ["Sum-0"]}],
                "key_findings": [{"finding": "Key SLA target met.", "refs": ["Sum-0"]}],
                "definitions": [{"term": "SLA", "definition": "Service Level Agreement"}],
                "action_items": ["Complete quarterly audit."],
                "study_notes": ["Review failover targets."],
            }
        if "Comparison Agent" in system_prompt:
            return {
                "overview": "Paper A focuses on latency [Ev-0] whereas Paper B emphasizes cost [Ev-1].",
                "similarities": ["Both target distributed cloud workloads."],
                "differences": ["Paper A uses caching; Paper B uses batching."],
                "conflicts": [{"topic": "Latency SLA", "description": "15ms vs 120ms", "evidence_ids": ["Ev-0", "Ev-1"]}],
                "numeric_comparisons": [{"metric": "Latency", "details": "15ms vs 120ms"}],
                "recommendation": "Use Paper A approach for real-time workloads.",
                "table": [
                    {
                        "dimension": "Methodology",
                        "values": {"paper_a.txt": "Low-latency caching", "paper_b.txt": "Batch processing"},
                        "assessment": "Paper A wins for interactive latency.",
                        "evidence_ids": ["Ev-0", "Ev-1"],
                    }
                ],
            }
        return {
            "direct_answer": "Based on evidence [Ev-0], the system achieved 99.9% uptime.",
            "facts": [{"statement": "System achieved 99.9% uptime.", "evidence_ids": ["Ev-0"]}],
            "interpretations": ["Reliability improved over baseline."],
            "patterns": ["Consistent SLA adherence."],
            "contradictions": [],
            "concepts_explained": [{"concept": "Failover", "explanation": "Automatic switchover on outage."}],
        }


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
    assert login.status_code == 200
    return {
        "user": reg.json(),
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _upload_doc(client, headers: dict, filename: str, content: bytes, content_type: str = "text/plain") -> dict:
    res = client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": (filename, io.BytesIO(content), content_type)},
    )
    assert res.status_code == 201
    return res.json()


@pytest.fixture
def mock_embeddings(monkeypatch):
    monkeypatch.setattr(
        EmbeddingService,
        "embed_text",
        classmethod(lambda cls, text: _det_embedding(text)),
    )
    monkeypatch.setattr(
        EmbeddingService,
        "embed_batch",
        classmethod(lambda cls, texts: [_det_embedding(t) for t in texts]),
    )


def test_router_intent_classification_and_minimal_plans():
    assert classify_intent("Summarize this PDF for me.") == "summarize"
    assert build_execution_plan("summarize") == ["extraction", "ocr", "summarization", "verification"]

    assert classify_intent("Compare these three research papers and identify the best approach.", num_documents=3) == "compare"
    assert build_execution_plan("compare", num_documents=3) == [
        "extraction", "ocr", "research", "analysis", "comparison", "verification"
    ]

    assert classify_intent("Check for contradictions between these two reports.", num_documents=2) == "contradictions"
    assert classify_intent("Extract tables and headings from this file.") == "extract"
    assert classify_intent("What is the failover SLA?") == "qa"

    intent, plan, mode = route_task("Give me short study notes summarizing this document")
    assert intent == "summarize"
    assert mode == "study_notes"
    assert "comparison" not in plan


def test_orchestrator_summarize_and_skip_ocr_when_text_available(client, db_session, mock_embeddings):
    user = _register_and_login(client, "SumAgent", "sumagent@example.com", "StrongSumPass1")
    doc = _upload_doc(
        client,
        user["headers"],
        "report.txt",
        b"# Executive Overview\nOur platform reached 99.9% uptime and reduced latency by 40%.",
    )
    assert doc["status"] == "Ready"

    orch = OrchestratorAgent(llm_provider=MockLLMProvider())
    state = orch.run_workflow(
        workflow_id="wf-sum-1",
        user_id=user["user"]["id"],
        task="Summarize this report with key findings.",
        document_ids=[doc["id"]],
        db=db_session,
    )

    assert state.status == "completed"
    assert state.intent == "summarize"
    assert state.summary is not None
    assert state.verification is not None
    assert state.verification.verified is True
    assert state.verification.valid_citations >= 1

    # OCR must be skipped because normal text chunks already exist
    status_by_agent = {s.agent: s.status for s in state.agent_statuses}
    assert status_by_agent["extraction"] == "completed"
    assert status_by_agent["ocr"] == "skipped"
    assert status_by_agent["summarization"] == "completed"
    assert status_by_agent["verification"] == "completed"


def test_orchestrator_compare_multiple_documents_end_to_end(client, db_session, mock_embeddings):
    user = _register_and_login(client, "CmpAgent", "cmpagent@example.com", "StrongCmpPass1")
    doc_a = _upload_doc(
        client,
        user["headers"],
        "paper_a.txt",
        b"Paper A uses distributed caching methodology and achieves 15ms latency on cloud workloads.",
    )
    doc_b = _upload_doc(
        client,
        user["headers"],
        "paper_b.txt",
        b"Paper B uses batch processing methodology and achieves 120ms latency with lower cloud cost.",
    )

    orch = OrchestratorAgent(llm_provider=MockLLMProvider())
    state = orch.run_workflow(
        workflow_id="wf-cmp-1",
        user_id=user["user"]["id"],
        task="Compare these two papers on latency and methodology.",
        document_ids=[doc_a["id"], doc_b["id"]],
        db=db_session,
    )

    assert state.status == "completed"
    assert state.intent == "compare"
    assert len(state.comparison_table) == 1
    assert state.comparison_table[0].dimension == "Methodology"
    assert state.analysis is not None
    assert state.verification is not None
    assert state.verification.verified is True
    assert "Paper A" in state.final_answer


def test_ocr_agent_runs_on_scanned_pdf_and_reports_unavailability(client, db_session, monkeypatch):
    user = _register_and_login(client, "OCRAgentUser", "ocragent@example.com", "StrongOCRPass1")

    # Upload scanned PDF while OCR is unavailable -> stored on disk with Failed OCR status
    monkeypatch.setattr(
        OCREngine,
        "get_status",
        classmethod(lambda cls: {"available": False, "reason": "Tesseract missing", "version": None, "command": None}),
    )
    scanned_doc = _upload_doc(
        client,
        user["headers"],
        "scan.pdf",
        _build_image_pdf_bytes(),
        content_type="application/pdf",
    )

    state = create_workflow_state(
        workflow_id="wf-ocr-1",
        user_id=user["user"]["id"],
        task="Extract text from scanned PDF",
        intent="extract",
        plan=["extraction", "ocr"],
        selected_document_ids=[scanned_doc["id"]],
    )

    ext_agent = DocumentExtractionAgent()
    ext_res = ext_agent.execute(state, db_session)
    assert ext_res.status == "completed"
    assert state.documents[0].needs_ocr is True

    # 1. Unavailable OCR reports honestly
    ocr_agent = OCRAgent()
    ocr_unavail = ocr_agent.execute(state, db_session)
    assert ocr_unavail.data["ocr_available"] is False
    assert ocr_unavail.warnings

    # 2. Available OCR extracts text and adds evidence
    monkeypatch.setattr(
        OCREngine,
        "get_status",
        classmethod(lambda cls: {"available": True, "reason": None, "version": "5.3.0", "command": "tesseract"}),
    )
    monkeypatch.setattr(OCREngine, "resolve_tesseract_cmd", classmethod(lambda cls: "tesseract"))
    with patch("pytesseract.image_to_string", return_value="Scanned invoice total is $5,400 due June 15."):
        ocr_ok = ocr_agent.execute(state, db_session)

    assert ocr_ok.data["processed_documents"] == 1
    assert any("5,400" in ev.content for ev in state.evidence)


def test_verification_agent_rejects_fabricated_citations_and_bad_pages(client, db_session, mock_embeddings):
    user = _register_and_login(client, "VerAgent", "veragent@example.com", "StrongVerPass1")
    doc = _upload_doc(
        client,
        user["headers"],
        "valid_doc.txt",
        b"Quarterly revenue reached 12 million dollars.",
    )
    chunk = db_session.query(DocumentChunk).filter(DocumentChunk.document_id == doc["id"]).first()
    assert chunk is not None

    state = create_workflow_state(
        workflow_id="wf-ver-1",
        user_id=user["user"]["id"],
        task="Check revenue",
        intent="qa",
        plan=["verification"],
        selected_document_ids=[doc["id"]],
    )
    state.draft_answer = "Revenue reached $12M [Ev-99]."
    state.citations = [
        Citation(
            document_id=doc["id"],
            chunk_id=chunk.vector_id,
            db_chunk_id=chunk.id,
            page_number=chunk.page_number,
            supporting_excerpt="Quarterly revenue reached 12 million dollars.",
        ),
        Citation(
            document_id=99999,
            chunk_id="fake-vec",
            page_number=1,
            supporting_excerpt="Fabricated doc citation.",
        ),
        Citation(
            document_id=doc["id"],
            chunk_id=chunk.vector_id,
            db_chunk_id=chunk.id,
            page_number=999,
            supporting_excerpt="Out-of-range page.",
        ),
    ]

    agent = VerificationAgent()
    res = agent.execute(state, db_session)
    assert res.status == "completed"
    report = state.verification
    assert report is not None
    assert report.verified is False
    assert report.valid_citations == 1
    assert report.fabricated_citations == 2  # 1 bad doc + 1 fabricated [Ev-99] inline ref
    assert report.invalid_page_references == 1
    assert len(state.citations) == 1


def test_agent_timeout_and_failure_handling(db_session):
    class SlowAgent(BaseAgent):
        name = "analysis"
        label = "Slow analysis"
        default_timeout_seconds = 0.05
        max_retries = 0

        def execute(self, state: WorkflowState, db):
            time.sleep(0.3)
            return AgentResponse(agent=self.name, status="completed")

    state = create_workflow_state(
        workflow_id="wf-timeout-1",
        user_id=1,
        task="Slow task",
        intent="analyze",
        plan=["analysis"],
        selected_document_ids=[],
    )
    res = SlowAgent().run(state, db_session, timeout_seconds=0.05)
    assert res.status == "failed"
    assert "timed out" in (res.error or "").lower()


def test_research_agent_lexical_fallback_when_embeddings_unavailable(client, db_session, monkeypatch, mock_embeddings):
    user = _register_and_login(client, "ResAgent", "resagent@example.com", "StrongResPass1")
    doc = _upload_doc(
        client,
        user["headers"],
        "sla.txt",
        b"Cloud failover SLA guarantees 15 minute recovery across primary regions.",
    )

    from app.core.exceptions import ProviderException

    def _fail_embed(cls, text):
        raise ProviderException(
            "Embedding provider is not configured (missing GEMINI_API_KEY).",
            provider="embedding",
            status_code=503,
        )

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    EmbeddingService._client = None
    monkeypatch.setattr(EmbeddingService, "embed_text", classmethod(_fail_embed))

    state = create_workflow_state(
        workflow_id="wf-res-1",
        user_id=user["user"]["id"],
        task="What is the failover recovery SLA?",
        intent="qa",
        plan=["research"],
        selected_document_ids=[doc["id"]],
    )
    state.documents = [
        DocumentContext(
            document_id=doc["id"],
            display_name="sla.txt",
            file_type="txt",
            page_count=1,
            status="Ready",
        )
    ]

    res = ResearchAgent().execute(state, db_session)
    assert res.status == "completed"
    assert res.data["retrieval_mode"] == "lexical_fallback"
    assert len(state.evidence) >= 1
    assert "15 minute" in state.evidence[0].content


def test_workflows_api_sync_lifecycle_and_user_isolation(client, monkeypatch, mock_embeddings):
    user_a = _register_and_login(client, "ApiUserA", "wf_a@example.com", "WorkflowPassA1")
    user_b = _register_and_login(client, "ApiUserB", "wf_b@example.com", "WorkflowPassB1")

    doc_a = _upload_doc(
        client,
        user_a["headers"],
        "alpha.txt",
        b"Alpha report achieved 99.9% uptime and 15ms response time.",
    )
    monkeypatch.setattr(workflow_manager, "_llm_provider", MockLLMProvider())

    # User B cannot launch a workflow targeting User A's document
    cross_res = client.post(
        "/api/v1/workflows",
        headers=user_b["headers"],
        json={"task": "Summarize alpha", "document_ids": [doc_a["id"]], "run_sync": True},
    )
    assert cross_res.status_code == status.HTTP_404_NOT_FOUND

    # User A runs a synchronous workflow
    res = client.post(
        "/api/v1/workflows",
        headers=user_a["headers"],
        json={
            "task": "Summarize alpha report",
            "document_ids": [doc_a["id"]],
            "run_sync": True,
        },
    )
    assert res.status_code == status.HTTP_200_OK
    body = res.json()
    wf_id = body["workflow_id"]
    assert body["status"] == "completed"
    assert body["intent"] == "summarize"
    assert body["verification"]["verified"] is True
    assert len(body["citations"]) >= 1

    # Status, list, and result endpoints work for owner
    status_res = client.get(f"/api/v1/workflows/{wf_id}", headers=user_a["headers"])
    assert status_res.status_code == 200
    assert status_res.json()["status"] == "completed"

    list_res = client.get("/api/v1/workflows", headers=user_a["headers"])
    assert list_res.status_code == 200
    assert any(item["workflow_id"] == wf_id for item in list_res.json())

    result_res = client.get(f"/api/v1/workflows/{wf_id}/result", headers=user_a["headers"])
    assert result_res.status_code == 200
    assert result_res.json()["final_answer"]

    # Cancel on completed workflow returns honest terminal status message
    cancel_res = client.post(f"/api/v1/workflows/{wf_id}/cancel", headers=user_a["headers"])
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "completed"

    # User B cannot access User A's workflow
    assert client.get(f"/api/v1/workflows/{wf_id}", headers=user_b["headers"]).status_code == 404
    assert client.get(f"/api/v1/workflows/{wf_id}/result", headers=user_b["headers"]).status_code == 404
    assert client.post(f"/api/v1/workflows/{wf_id}/cancel", headers=user_b["headers"]).status_code == 404
    assert client.get("/api/v1/workflows", headers=user_b["headers"]).json() == []
