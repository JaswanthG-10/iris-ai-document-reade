from __future__ import annotations

import re
from typing import List, Optional, Tuple

from app.schemas.agent_schemas import AgentName
from app.schemas.workflow_schemas import SummaryMode, WorkflowIntent

COMPARE_KEYWORDS = re.compile(
    r"\b(compare|comparison|versus|vs\.?|difference|differences|similarities|better approach|best approach|which (?:paper|doc|document|report)|contrast)\b",
    re.IGNORECASE,
)
CONTRADICTION_KEYWORDS = re.compile(
    r"\b(contradict|contradiction|contradictions|conflict|conflicting|inconsistent|inconsistency|disagree|discrepanc(?:y|ies))\b",
    re.IGNORECASE,
)
SUMMARIZE_KEYWORDS = re.compile(
    r"\b(summarize|summarise|summary|tldr|tl;dr|overview|abstract|study notes|action items|key takeaways|digest|exec(?:utive)? summary|brief)\b",
    re.IGNORECASE,
)
ANALYZE_KEYWORDS = re.compile(
    r"\b(analyze|analyse|analysis|trend|trends|pattern|patterns|insight|insights|evaluate|evaluation|assess|explain|financial report|implication|implications|root cause)\b",
    re.IGNORECASE,
)
EXTRACT_KEYWORDS = re.compile(
    r"\b(extract|tables?|figures?|headings?|metadata|list all|pull out|definitions?)\b",
    re.IGNORECASE,
)
RESEARCH_KEYWORDS = re.compile(
    r"\b(research|across all|across multiple|find evidence|literature|survey|what do the documents say)\b",
    re.IGNORECASE,
)


def detect_summary_mode(task: str, requested_mode: SummaryMode = "executive") -> SummaryMode:
    """Infers summary mode from natural-language task when user leaves default."""
    if requested_mode != "executive":
        return requested_mode
    lower = (task or "").lower()
    if "study note" in lower:
        return "study_notes"
    if "action item" in lower:
        return "action_items"
    if "definition" in lower:
        return "definitions"
    if "section" in lower:
        return "section_wise"
    if "key finding" in lower:
        return "key_findings"
    if "detailed" in lower:
        return "detailed"
    if "short" in lower or "brief" in lower or "tl;dr" in lower or "tldr" in lower:
        return "short"
    return "executive"


def classify_intent(
    task: str,
    *,
    num_documents: int = 0,
    explicit_intent: Optional[WorkflowIntent] = None,
) -> WorkflowIntent:
    """Classifies user request into a concrete WorkflowIntent."""
    if explicit_intent is not None:
        return explicit_intent

    text = (task or "").strip()
    if CONTRADICTION_KEYWORDS.search(text):
        return "contradictions"
    if COMPARE_KEYWORDS.search(text) and num_documents != 1:
        return "compare"
    if SUMMARIZE_KEYWORDS.search(text):
        return "summarize"
    if ANALYZE_KEYWORDS.search(text):
        return "analyze"
    if EXTRACT_KEYWORDS.search(text):
        return "extract"
    if RESEARCH_KEYWORDS.search(text):
        return "research"
    return "qa"


def build_execution_plan(
    intent: WorkflowIntent,
    *,
    num_documents: int = 0,
) -> List[AgentName]:
    """Builds the minimal ordered agent execution plan for an intent.

    NOTE: OCRAgent is included after extraction and automatically skips in-place
    when no scanned/image-only pages are detected, avoiding unnecessary OCR work.
    """
    if intent == "summarize":
        return ["extraction", "ocr", "summarization", "verification"]

    if intent == "compare":
        return ["extraction", "ocr", "research", "analysis", "comparison", "verification"]

    if intent == "contradictions":
        if num_documents == 1:
            return ["extraction", "ocr", "research", "analysis", "verification"]
        return ["extraction", "ocr", "research", "analysis", "comparison", "verification"]

    if intent == "extract":
        return ["extraction", "ocr", "research", "verification"]

    if intent in {"analyze", "research", "qa"}:
        return ["extraction", "ocr", "research", "analysis", "verification"]

    return ["extraction", "ocr", "research", "analysis", "verification"]


def route_task(
    task: str,
    *,
    num_documents: int = 0,
    explicit_intent: Optional[WorkflowIntent] = None,
    requested_summary_mode: SummaryMode = "executive",
) -> Tuple[WorkflowIntent, List[AgentName], SummaryMode]:
    """Returns (intent, execution_plan, summary_mode) for a user request."""
    intent = classify_intent(task, num_documents=num_documents, explicit_intent=explicit_intent)
    plan = build_execution_plan(intent, num_documents=num_documents)
    summary_mode = detect_summary_mode(task, requested_summary_mode)
    return intent, plan, summary_mode
