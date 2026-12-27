from __future__ import annotations

import json
import logging
import threading
import uuid
from datetime import datetime, timezone
from typing import Callable, List, Optional

from sqlalchemy.orm import Session

from app.agents.orchestrator import OrchestratorAgent
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.exceptions import NotFoundException, ValidationException
from app.models.workflow import AgentWorkflow
from app.orchestration.router import route_task
from app.orchestration.state import build_initial_statuses
from app.repositories.document_repository import DocumentRepository
from app.schemas.agent_schemas import AgentExecutionStatus
from app.schemas.workflow_schemas import (
    WorkflowCancelResponse,
    WorkflowRequest,
    WorkflowResult,
    WorkflowState,
    WorkflowSummary,
)
from app.services.llm_provider import LLMProvider

logger = logging.getLogger("documind")


def _json_dumps(data) -> str:
    return json.dumps(data, default=str)


def _record_to_summary(row: AgentWorkflow) -> WorkflowSummary:
    return WorkflowSummary(
        workflow_id=row.id,
        task=row.task,
        intent=row.intent,  # type: ignore[arg-type]
        status=row.status,  # type: ignore[arg-type]
        current_step=row.current_step,
        selected_document_ids=json.loads(row.selected_document_ids_json or "[]"),
        plan=json.loads(row.plan_json or "[]"),
        agent_statuses=[
            AgentExecutionStatus.model_validate(item)
            for item in json.loads(row.agent_statuses_json or "[]")
        ],
        error_message=row.error_message,
        created_at=row.created_at,
        updated_at=row.updated_at,
        completed_at=row.completed_at,
    )


def _state_to_result_payload(state: WorkflowState) -> dict:
    return {
        "final_answer": state.final_answer,
        "documents": [d.model_dump(mode="json") for d in state.documents],
        "citations": [c.model_dump(mode="json") for c in state.citations],
        "verification": state.verification.model_dump(mode="json") if state.verification else None,
        "summary": state.summary,
        "analysis": state.analysis,
        "comparison": state.comparison,
        "comparison_table": [r.model_dump(mode="json") for r in state.comparison_table],
        "warnings": list(state.warnings),
        "agent_outputs": [o.model_dump(mode="json") for o in state.agent_outputs],
        "evidence_count": len(state.evidence),
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


def _record_to_result(row: AgentWorkflow) -> WorkflowResult:
    summary = _record_to_summary(row)
    payload = json.loads(row.result_json) if row.result_json else {}
    return WorkflowResult(
        **summary.model_dump(),
        final_answer=payload.get("final_answer", ""),
        documents=payload.get("documents", []),
        citations=payload.get("citations", []),
        verification=payload.get("verification"),
        summary=payload.get("summary"),
        analysis=payload.get("analysis"),
        comparison=payload.get("comparison"),
        comparison_table=payload.get("comparison_table", []),
        warnings=payload.get("warnings", []),
        agent_outputs=payload.get("agent_outputs", []),
        evidence_count=payload.get("evidence_count", 0),
        generated_at=payload.get("generated_at", row.updated_at),
    )


class WorkflowManager:
    """Manages persistent multi-agent workflow lifecycles with strict tenant isolation."""

    def __init__(
        self,
        *,
        llm_provider: Optional[LLMProvider] = None,
        session_factory: Callable[[], Session] = SessionLocal,
    ) -> None:
        self._llm_provider = llm_provider
        self._session_factory = session_factory
        self._cancel_flags: dict[str, threading.Event] = {}
        self._lock = threading.Lock()

    def _validate_user_documents(
        self,
        db: Session,
        user_id: int,
        requested_doc_ids: Optional[List[int]],
    ) -> List[int]:
        if requested_doc_ids is None or len(requested_doc_ids) == 0:
            owned = DocumentRepository.list_all(db, user_id)
            return [d.id for d in owned]

        unique_ids = list(dict.fromkeys(requested_doc_ids))
        if any(doc_id < 1 for doc_id in unique_ids):
            raise ValidationException("Document IDs must be positive integers.")

        owned = DocumentRepository.get_by_ids(db, unique_ids, user_id)
        if len(owned) != len(unique_ids):
            raise NotFoundException(
                "One or more selected documents were not found or access was denied."
            )
        return unique_ids

    def _persist_state(self, db: Session, workflow_id: str, state: WorkflowState) -> None:
        row = db.query(AgentWorkflow).filter(AgentWorkflow.id == workflow_id).first()
        if row is None:
            return
        row.status = state.status
        row.current_step = state.current_step
        row.intent = state.intent
        row.plan_json = _json_dumps(state.plan)
        row.selected_document_ids_json = _json_dumps(state.selected_document_ids)
        row.agent_statuses_json = _json_dumps(
            [s.model_dump(mode="json") for s in state.agent_statuses]
        )
        row.error_message = state.error_message
        row.updated_at = datetime.now(timezone.utc)
        if state.completed_at is not None:
            row.completed_at = state.completed_at
        if state.status in {"completed", "failed", "cancelled"}:
            row.result_json = _json_dumps(_state_to_result_payload(state))
        db.commit()

    def _execute_workflow(
        self,
        workflow_id: str,
        user_id: int,
        req: WorkflowRequest,
        doc_ids: List[int],
        *,
        db: Optional[Session] = None,
    ) -> WorkflowState:
        owns_session = db is None
        session = db if db is not None else self._session_factory()
        orchestrator = OrchestratorAgent(llm_provider=self._llm_provider)

        with self._lock:
            cancel_event = self._cancel_flags.setdefault(workflow_id, threading.Event())

        def _is_cancelled() -> bool:
            if cancel_event.is_set():
                return True
            row = (
                session.query(AgentWorkflow.cancel_requested)
                .filter(AgentWorkflow.id == workflow_id)
                .first()
            )
            return bool(row and row[0])

        def _on_change(state: WorkflowState) -> None:
            try:
                self._persist_state(session, workflow_id, state)
            except Exception:
                session.rollback()

        try:
            state = orchestrator.run_workflow(
                workflow_id=workflow_id,
                user_id=user_id,
                task=req.task.strip(),
                document_ids=doc_ids,
                db=session,
                explicit_intent=req.intent,
                summary_mode=req.summary_mode,
                top_k=req.top_k,
                similarity_threshold=req.similarity_threshold,
                on_state_change=_on_change,
                is_cancelled=_is_cancelled,
            )
            return state
        except Exception as exc:
            logger.exception("Unhandled workflow error for %s (%s)", workflow_id, type(exc).__name__)
            session.rollback()
            row = session.query(AgentWorkflow).filter(AgentWorkflow.id == workflow_id).first()
            if row is not None:
                row.status = "failed"
                row.current_step = "Failed"
                row.error_message = "Workflow execution encountered an unexpected error."
                row.completed_at = datetime.now(timezone.utc)
                session.commit()
            raise
        finally:
            with self._lock:
                self._cancel_flags.pop(workflow_id, None)
            if owns_session:
                session.close()

    def start_workflow(
        self,
        db: Session,
        user_id: int,
        req: WorkflowRequest,
    ) -> WorkflowSummary | WorkflowResult:
        """Creates a workflow record and executes it either inline (run_sync=True) or in a background thread."""
        doc_ids = self._validate_user_documents(db, user_id, req.document_ids)
        intent, plan, _ = route_task(
            req.task.strip(),
            num_documents=len(doc_ids),
            explicit_intent=req.intent,
            requested_summary_mode=req.summary_mode,
        )
        initial_statuses = build_initial_statuses(plan)
        workflow_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc)

        row = AgentWorkflow(
            id=workflow_id,
            user_id=user_id,
            task=req.task.strip(),
            intent=intent,
            status="queued",
            current_step="Queued",
            selected_document_ids_json=_json_dumps(doc_ids),
            plan_json=_json_dumps(plan),
            agent_statuses_json=_json_dumps([s.model_dump(mode="json") for s in initial_statuses]),
            cancel_requested=False,
            created_at=now,
            updated_at=now,
        )
        db.add(row)
        db.commit()
        db.refresh(row)

        if req.run_sync:
            self._execute_workflow(workflow_id, user_id, req, doc_ids, db=db)
            db.refresh(row)
            return _record_to_result(row)

        if settings.WORKFLOW_EXECUTOR == "celery" and settings.CELERY_BROKER_URL:
            try:
                from app.workers.tasks import execute_workflow_task

                if execute_workflow_task is not None:
                    execute_workflow_task.delay(
                        workflow_id,
                        user_id,
                        req.model_dump(mode="json"),
                    )
                    return _record_to_summary(row)
            except Exception as exc:
                logger.warning(
                    "Failed to enqueue workflow %s via Celery (%s); falling back to local thread.",
                    workflow_id,
                    type(exc).__name__,
                )

        with self._lock:
            self._cancel_flags[workflow_id] = threading.Event()

        worker = threading.Thread(
            target=self._execute_workflow,
            args=(workflow_id, user_id, req, doc_ids),
            daemon=True,
            name=f"workflow-{workflow_id[:8]}",
        )
        worker.start()
        return _record_to_summary(row)

    def list_workflows(self, db: Session, user_id: int, limit: int = 30) -> List[WorkflowSummary]:
        rows = (
            db.query(AgentWorkflow)
            .filter(AgentWorkflow.user_id == user_id)
            .order_by(AgentWorkflow.created_at.desc())
            .limit(max(1, min(limit, 100)))
            .all()
        )
        return [_record_to_summary(r) for r in rows]

    def get_workflow_status(self, db: Session, user_id: int, workflow_id: str) -> WorkflowSummary:
        row = (
            db.query(AgentWorkflow)
            .filter(AgentWorkflow.id == workflow_id, AgentWorkflow.user_id == user_id)
            .first()
        )
        if row is None:
            raise NotFoundException("Workflow not found or access denied.")
        return _record_to_summary(row)

    def get_workflow_result(self, db: Session, user_id: int, workflow_id: str) -> WorkflowResult:
        row = (
            db.query(AgentWorkflow)
            .filter(AgentWorkflow.id == workflow_id, AgentWorkflow.user_id == user_id)
            .first()
        )
        if row is None:
            raise NotFoundException("Workflow not found or access denied.")
        return _record_to_result(row)

    def cancel_workflow(self, db: Session, user_id: int, workflow_id: str) -> WorkflowCancelResponse:
        row = (
            db.query(AgentWorkflow)
            .filter(AgentWorkflow.id == workflow_id, AgentWorkflow.user_id == user_id)
            .first()
        )
        if row is None:
            raise NotFoundException("Workflow not found or access denied.")

        if row.status in {"completed", "failed", "cancelled"}:
            return WorkflowCancelResponse(
                workflow_id=workflow_id,
                status=row.status,  # type: ignore[arg-type]
                message=f"Workflow already finished with status '{row.status}'.",
            )

        row.cancel_requested = True
        row.current_step = "Cancelling"
        if row.status == "queued":
            row.status = "cancelled"
            row.current_step = "Cancelled"
            row.completed_at = datetime.now(timezone.utc)
        row.updated_at = datetime.now(timezone.utc)
        db.commit()

        with self._lock:
            ev = self._cancel_flags.get(workflow_id)
            if ev is not None:
                ev.set()

        return WorkflowCancelResponse(
            workflow_id=workflow_id,
            status=row.status,  # type: ignore[arg-type]
            message="Cancellation requested." if row.status != "cancelled" else "Workflow cancelled.",
        )


workflow_manager = WorkflowManager()
