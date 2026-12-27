from __future__ import annotations

import logging
import time
from abc import ABC, abstractmethod
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from typing import Callable, Optional

from sqlalchemy.orm import Session

from app.schemas.agent_schemas import AgentName, AgentResponse
from app.schemas.workflow_schemas import WorkflowState

logger = logging.getLogger("documind")


class AgentCancelledError(Exception):
    """Raised cooperatively when a workflow cancellation request is observed."""


class BaseAgent(ABC):
    """Base contract for all Iris AI specialised agents."""

    name: AgentName
    label: str
    default_timeout_seconds: float = 45.0
    max_retries: int = 1

    @abstractmethod
    def execute(self, state: WorkflowState, db: Session) -> AgentResponse:
        """Executes the agent's domain task using shared workflow state."""

    def run(
        self,
        state: WorkflowState,
        db: Session,
        *,
        timeout_seconds: Optional[float] = None,
        is_cancelled: Optional[Callable[[], bool]] = None,
    ) -> AgentResponse:
        """Runs execute() with cancellation checks, bounded timeout, and bounded retries."""
        effective_timeout = float(timeout_seconds or self.default_timeout_seconds)
        attempts = 0
        last_error = ""

        while attempts <= self.max_retries:
            if state.cancel_requested or (is_cancelled is not None and is_cancelled()):
                return AgentResponse(
                    agent=self.name,
                    status="cancelled",
                    summary=f"{self.label} cancelled before execution.",
                    error="Workflow was cancelled.",
                )

            attempts += 1
            start = time.perf_counter()
            try:
                with ThreadPoolExecutor(max_workers=1) as pool:
                    future = pool.submit(self.execute, state, db)
                    response = future.result(timeout=effective_timeout)
                response.duration_ms = int((time.perf_counter() - start) * 1000)
                return response
            except AgentCancelledError:
                return AgentResponse(
                    agent=self.name,
                    status="cancelled",
                    summary=f"{self.label} cancelled.",
                    error="Workflow was cancelled.",
                    duration_ms=int((time.perf_counter() - start) * 1000),
                )
            except FuturesTimeoutError:
                last_error = f"{self.label} timed out after {effective_timeout:.0f}s."
                logger.warning("Agent %s timed out on workflow %s (attempt %d)", self.name, state.workflow_id, attempts)
            except Exception as exc:
                last_error = str(exc) or f"{self.label} failed ({type(exc).__name__})."
                logger.warning(
                    "Agent %s failed on workflow %s (attempt %d): %s",
                    self.name,
                    state.workflow_id,
                    attempts,
                    type(exc).__name__,
                )

            if attempts <= self.max_retries:
                time.sleep(min(0.25 * attempts, 1.0))

        return AgentResponse(
            agent=self.name,
            status="failed",
            summary=f"{self.label} failed.",
            error=last_error,
        )
