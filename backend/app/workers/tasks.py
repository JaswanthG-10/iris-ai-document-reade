from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.workflow import AgentWorkflow
from app.orchestration.workflow import workflow_manager
from app.schemas.workflow_schemas import WorkflowRequest
from app.workers.celery_app import celery_app

logger = logging.getLogger("documind")


def _run_workflow_with_fresh_session(
    workflow_id: str,
    user_id: int,
    request_payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Executes a persisted workflow using an independent SQLAlchemy session."""
    req = WorkflowRequest.model_validate(request_payload)
    db = SessionLocal()
    try:
        row = (
            db.query(AgentWorkflow)
            .filter(AgentWorkflow.id == workflow_id, AgentWorkflow.user_id == user_id)
            .first()
        )
        if row is None:
            logger.warning("Workflow %s not found for user %s; skipping.", workflow_id, user_id)
            return {"workflow_id": workflow_id, "status": "not_found"}

        if row.cancel_requested or row.status == "cancelled":
            row.status = "cancelled"
            row.current_step = "Cancelled"
            row.completed_at = row.completed_at or datetime.now(timezone.utc)
            db.commit()
            return {"workflow_id": workflow_id, "status": "cancelled"}

        import json

        doc_ids = json.loads(row.selected_document_ids_json or "[]")
        state = workflow_manager._execute_workflow(
            workflow_id=workflow_id,
            user_id=user_id,
            req=req,
            doc_ids=doc_ids,
            db=db,
        )
        return {"workflow_id": workflow_id, "status": state.status}
    finally:
        db.close()


if celery_app is not None:

    @celery_app.task(
        name="iris_ai.execute_workflow",
        bind=True,
        max_retries=settings.WORKFLOW_TASK_MAX_RETRIES,
        soft_time_limit=settings.WORKFLOW_TASK_SOFT_TIME_LIMIT,
        time_limit=settings.WORKFLOW_TASK_TIME_LIMIT,
    )
    def execute_workflow_task(
        self,
        workflow_id: str,
        user_id: int,
        request_payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Durable Celery task executing a multi-agent workflow with bounded retries."""
        try:
            return _run_workflow_with_fresh_session(workflow_id, user_id, request_payload)
        except Exception as exc:
            logger.warning(
                "Celery workflow %s failed (retry %d/%d): %s",
                workflow_id,
                self.request.retries,
                self.max_retries,
                type(exc).__name__,
            )
            if self.request.retries < self.max_retries:
                raise self.retry(exc=exc, countdown=min(2 ** (self.request.retries + 1), 16))
            raise
else:
    execute_workflow_task = None
