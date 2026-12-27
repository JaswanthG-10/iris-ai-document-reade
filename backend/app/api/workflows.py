from typing import List, Union

from fastapi import APIRouter, Depends, Path, Query, Response, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.orchestration.workflow import workflow_manager
from app.schemas.workflow_schemas import (
    WorkflowCancelResponse,
    WorkflowRequest,
    WorkflowResult,
    WorkflowSummary,
)

router = APIRouter()


@router.post(
    "",
    response_model=Union[WorkflowResult, WorkflowSummary],
    status_code=status.HTTP_202_ACCEPTED,
)
def start_workflow(
    req: WorkflowRequest,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Starts a multi-agent document intelligence workflow.

    By default executes asynchronously in a worker thread and returns 202 with workflow ID.
    When `run_sync=true`, executes inline and returns 200 with the full WorkflowResult.
    """
    outcome = workflow_manager.start_workflow(db, current_user.id, req)
    if req.run_sync:
        response.status_code = status.HTTP_200_OK
    return outcome


@router.get("", response_model=List[WorkflowSummary])
def list_workflows(
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists recent multi-agent workflows owned by the authenticated user."""
    return workflow_manager.list_workflows(db, current_user.id, limit=limit)


@router.get("/{workflow_id}", response_model=WorkflowSummary)
def get_workflow_status(
    workflow_id: str = Path(..., min_length=1, max_length=64),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns live status, execution plan, and per-agent task states for an owned workflow."""
    return workflow_manager.get_workflow_status(db, current_user.id, workflow_id)


@router.get("/{workflow_id}/result", response_model=WorkflowResult)
def get_workflow_result(
    workflow_id: str = Path(..., min_length=1, max_length=64),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns the full result, verified citations, and structured outputs for an owned workflow."""
    return workflow_manager.get_workflow_result(db, current_user.id, workflow_id)


@router.post("/{workflow_id}/cancel", response_model=WorkflowCancelResponse)
def cancel_workflow(
    workflow_id: str = Path(..., min_length=1, max_length=64),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Requests cooperative cancellation for an active workflow owned by the authenticated user."""
    return workflow_manager.cancel_workflow(db, current_user.id, workflow_id)
