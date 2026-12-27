from __future__ import annotations

import logging
from typing import Callable, Dict, Optional

from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.orchestration.state import AGENT_LABELS, update_agent_status
from app.schemas.agent_schemas import AgentName
from app.schemas.workflow_schemas import WorkflowState

logger = logging.getLogger("documind")

StateCallback = Callable[[WorkflowState], None]
CancelCheck = Callable[[], bool]


class WorkflowGraph:
    """LangGraph-inspired typed state-graph runner executing planned agents with real status tracking."""

    def __init__(self, agents: Dict[AgentName, BaseAgent]) -> None:
        self._agents = agents

    def run(
        self,
        state: WorkflowState,
        db: Session,
        *,
        on_state_change: Optional[StateCallback] = None,
        is_cancelled: Optional[CancelCheck] = None,
        default_timeout_seconds: Optional[float] = None,
    ) -> WorkflowState:
        """Executes every agent in state.plan sequentially while respecting cancellations and errors."""

        def _notify() -> None:
            if on_state_change is not None:
                try:
                    on_state_change(state)
                except Exception as exc:
                    logger.warning("Workflow state callback error (%s): %s", state.workflow_id, type(exc).__name__)

        state.status = "running"
        _notify()

        for agent_name in state.plan:
            if state.cancel_requested or (is_cancelled is not None and is_cancelled()):
                state.cancel_requested = True
                state.status = "cancelled"
                state.current_step = "Cancelled"
                update_agent_status(state, agent_name, "cancelled", message="Workflow cancelled.")
                _notify()
                return state

            agent = self._agents.get(agent_name)
            if agent is None:
                update_agent_status(
                    state,
                    agent_name,
                    "skipped",
                    message=f"Agent '{agent_name}' is not registered.",
                )
                _notify()
                continue

            # Conditional skip: OCRAgent does not need to run when no document requires OCR
            if agent_name == "ocr" and not any(doc.needs_ocr for doc in state.documents):
                update_agent_status(
                    state,
                    agent_name,
                    "skipped",
                    message="Skipped: all documents already have extractable text.",
                )
                _notify()
                continue

            label = AGENT_LABELS.get(agent_name, agent.label)
            state.current_step = label
            update_agent_status(state, agent_name, "running", message=label)
            _notify()

            response = agent.run(
                state,
                db,
                timeout_seconds=default_timeout_seconds,
                is_cancelled=is_cancelled,
            )
            state.agent_outputs.append(response)
            state.warnings.extend(response.warnings)

            if response.status == "cancelled":
                state.cancel_requested = True
                state.status = "cancelled"
                state.current_step = "Cancelled"
                update_agent_status(
                    state,
                    agent_name,
                    "cancelled",
                    message=response.summary or "Cancelled",
                    error=response.error,
                    duration_ms=response.duration_ms,
                )
                _notify()
                return state

            if response.status == "failed":
                update_agent_status(
                    state,
                    agent_name,
                    "failed",
                    message=response.summary or f"{label} failed.",
                    error=response.error,
                    duration_ms=response.duration_ms,
                )
                # Verification failure or optional OCR failure should not wipe out extracted evidence;
                # core generation agent failure terminates the workflow honestly with error status.
                if agent_name in {"extraction", "research", "analysis", "summarization", "comparison"}:
                    state.status = "failed"
                    state.current_step = "Failed"
                    state.error_message = response.error or f"{label} failed."
                    _notify()
                    return state
                _notify()
                continue

            update_agent_status(
                state,
                agent_name,
                response.status,
                message=response.summary,
                duration_ms=response.duration_ms,
            )
            _notify()

        return state
