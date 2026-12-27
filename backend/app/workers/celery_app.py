from __future__ import annotations

import logging
from typing import Any, Dict

from app.core.config import settings

logger = logging.getLogger("documind")

celery_app = None
if settings.CELERY_BROKER_URL:
    try:
        from celery import Celery

        celery_app = Celery(
            "iris_ai",
            broker=settings.CELERY_BROKER_URL,
            backend=settings.CELERY_RESULT_BACKEND or settings.CELERY_BROKER_URL,
            include=["app.workers.tasks"],
        )
        celery_app.conf.update(
            task_serializer="json",
            accept_content=["json"],
            result_serializer="json",
            timezone="UTC",
            enable_utc=True,
            task_track_started=True,
            task_acks_late=True,
            worker_prefetch_multiplier=1,
            task_reject_on_worker_lost=True,
            task_soft_time_limit=settings.WORKFLOW_TASK_SOFT_TIME_LIMIT,
            task_time_limit=settings.WORKFLOW_TASK_TIME_LIMIT,
            broker_connection_retry_on_startup=True,
        )
    except ImportError:
        logger.warning(
            "Celery package is not installed; falling back to local thread workflow executor."
        )
        celery_app = None


def get_worker_health() -> Dict[str, Any]:
    """Reports background workflow executor mode and Celery worker connectivity."""
    executor = settings.WORKFLOW_EXECUTOR
    if executor != "celery" or not settings.CELERY_BROKER_URL:
        return {
            "mode": "thread",
            "status": "local",
            "active_workers": 0,
            "note": "Configure REDIS_URL/CELERY_BROKER_URL and WORKFLOW_EXECUTOR=celery for durable production workers.",
        }

    if celery_app is None:
        return {
            "mode": "celery",
            "status": "unavailable (celery not installed)",
            "active_workers": 0,
        }

    try:
        inspector = celery_app.control.inspect(timeout=1.5)
        pong = inspector.ping() or {}
        worker_names = sorted(pong.keys())
        return {
            "mode": "celery",
            "status": "connected" if worker_names else "no_workers_responding",
            "active_workers": len(worker_names),
            "workers": worker_names,
        }
    except Exception as exc:
        logger.warning("Celery worker health check failed: %s", type(exc).__name__)
        return {
            "mode": "celery",
            "status": f"unavailable ({type(exc).__name__})",
            "active_workers": 0,
        }
