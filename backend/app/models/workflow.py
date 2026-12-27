from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text

from app.models.base import Base


class AgentWorkflow(Base):
    """Persistent record tracking a multi-agent workflow execution and its structured result."""

    __tablename__ = "agent_workflows"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    task = Column(Text, nullable=False)
    intent = Column(String(32), nullable=False, default="qa")
    status = Column(String(32), nullable=False, default="queued", index=True)
    current_step = Column(String(128), nullable=False, default="Queued")
    selected_document_ids_json = Column(Text, nullable=False, default="[]")
    plan_json = Column(Text, nullable=False, default="[]")
    agent_statuses_json = Column(Text, nullable=False, default="[]")
    result_json = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    cancel_requested = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    completed_at = Column(DateTime, nullable=True)

    def __repr__(self) -> str:
        return f"<AgentWorkflow id={self.id} user_id={self.user_id} status='{self.status}'>"
