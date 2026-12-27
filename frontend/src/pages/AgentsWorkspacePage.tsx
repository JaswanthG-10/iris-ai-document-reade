import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Workflow,
  Play,
  Square,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  SkipForward,
  ShieldCheck,
  ShieldAlert,
  FileText,
  Upload,
  History,
  AlertTriangle
} from "lucide-react";
import { Button } from "../components/ui/DesignSystem";
import { workflowApi } from "../services/api";
import { useToast } from "../context/ToastContext";
import type {
  Document,
  AgentStatusValue,
  SummaryMode,
  WorkflowIntent,
  WorkflowSummary,
  WorkflowResult
} from "../types";

interface AgentsWorkspacePageProps {
  documents: Document[];
  onOpenUpload: () => void;
  onSelectDoc: (docId: number) => void;
}

const PRESETS: Array<{ label: string; task: string; intent: WorkflowIntent }> = [
  {
    label: "Summarize PDF",
    task: "Summarize the selected document with key findings and citations.",
    intent: "summarize"
  },
  {
    label: "Compare Papers",
    task: "Compare the selected documents across methodologies, metrics, findings, and identify the best approach.",
    intent: "compare"
  },
  {
    label: "Analyse Report",
    task: "Analyse the key patterns, trends, and insights in the selected documents, separating facts from interpretations.",
    intent: "analyze"
  },
  {
    label: "Find Contradictions",
    task: "Identify any contradictions, conflicting numbers, or inconsistencies across the selected documents.",
    intent: "contradictions"
  },
  {
    label: "Extract Tables & Facts",
    task: "Extract headings, metadata, tables, and key factual entries from the selected documents.",
    intent: "extract"
  },
  {
    label: "Research Topic",
    task: "Research the main conclusions and supporting evidence across all selected documents.",
    intent: "research"
  }
];

const SUMMARY_MODES: Array<{ value: SummaryMode; label: string }> = [
  { value: "executive", label: "Executive" },
  { value: "short", label: "Short" },
  { value: "detailed", label: "Detailed" },
  { value: "section_wise", label: "Section-wise" },
  { value: "key_findings", label: "Key findings" },
  { value: "definitions", label: "Definitions" },
  { value: "action_items", label: "Action items" },
  { value: "study_notes", label: "Study notes" }
];

const statusBadge = (status: AgentStatusValue) => {
  switch (status) {
    case "completed":
      return {
        icon: <CheckCircle2 className="w-4 h-4 text-[var(--success,#16a34a)] shrink-0" />,
        pill: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
        text: "Completed"
      };
    case "running":
      return {
        icon: <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />,
        pill: "bg-accent/10 text-accent-ink border-accent/20",
        text: "Running"
      };
    case "failed":
      return {
        icon: <XCircle className="w-4 h-4 text-[var(--danger)] shrink-0" />,
        pill: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
        text: "Failed"
      };
    case "cancelled":
      return {
        icon: <Square className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
        pill: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
        text: "Cancelled"
      };
    case "skipped":
      return {
        icon: <SkipForward className="w-4 h-4 text-ink-muted shrink-0" />,
        pill: "bg-raised text-ink-muted border-hairline",
        text: "Skipped"
      };
    default:
      return {
        icon: <Clock className="w-4 h-4 text-ink-muted shrink-0" />,
        pill: "bg-raised text-ink-secondary border-hairline",
        text: "Pending"
      };
  }
};

export const AgentsWorkspacePage: React.FC<AgentsWorkspacePageProps> = ({
  documents,
  onOpenUpload,
  onSelectDoc
}) => {
  const { toast } = useToast();
  const [task, setTask] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState<number[]>([]);
  const [explicitIntent, setExplicitIntent] = useState<WorkflowIntent | "auto">("auto");
  const [summaryMode, setSummaryMode] = useState<SummaryMode>("executive");
  const [submitting, setSubmitting] = useState(false);

  const [history, setHistory] = useState<WorkflowSummary[]>([]);
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowSummary | null>(null);
  const [activeResult, setActiveResult] = useState<WorkflowResult | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const items = await workflowApi.list(15);
      setHistory(items);
    } catch {
      // Non-blocking history fetch
    }
  }, []);

  const loadResult = useCallback(async (workflowId: string) => {
    try {
      const result = await workflowApi.getResult(workflowId);
      setActiveWorkflow(result);
      setActiveResult(result);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Could not load workflow result",
        description: err?.message || "Unexpected error"
      });
    }
  }, [toast]);

  const startPolling = useCallback(
    (workflowId: string) => {
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const latest = await workflowApi.getStatus(workflowId);
          setActiveWorkflow(latest);
          if (latest.status === "completed" || latest.status === "failed" || latest.status === "cancelled") {
            stopPolling();
            await loadResult(workflowId);
            loadHistory();
          }
        } catch {
          stopPolling();
        }
      }, 1000);
    },
    [stopPolling, loadResult, loadHistory]
  );

  useEffect(() => {
    loadHistory();
    return () => stopPolling();
  }, [loadHistory, stopPolling]);

  const toggleDoc = (id: number) => {
    setSelectedDocIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRunWorkflow = async () => {
    const trimmed = task.trim();
    if (!trimmed) {
      toast({
        variant: "info",
        title: "Task required",
        description: "Describe a task or choose one of the quick presets."
      });
      return;
    }
    setSubmitting(true);
    setActiveResult(null);
    try {
      const started = await workflowApi.start({
        task: trimmed,
        document_ids: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        intent: explicitIntent === "auto" ? undefined : explicitIntent,
        summary_mode: summaryMode,
        run_sync: false
      });
      setActiveWorkflow(started);
      if (started.status === "completed" || started.status === "failed" || started.status === "cancelled") {
        await loadResult(started.workflow_id);
      } else {
        startPolling(started.workflow_id);
      }
      loadHistory();
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Workflow failed to start",
        description: err?.message || "Please check your documents and try again."
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelWorkflow = async () => {
    if (!activeWorkflow) return;
    try {
      const res = await workflowApi.cancel(activeWorkflow.workflow_id);
      toast({ variant: "info", title: "Cancellation requested", description: res.message });
      const latest = await workflowApi.getStatus(activeWorkflow.workflow_id);
      setActiveWorkflow(latest);
      if (latest.status === "cancelled") {
        stopPolling();
        await loadResult(activeWorkflow.workflow_id);
        loadHistory();
      }
    } catch (err: any) {
      toast({ variant: "error", title: "Cancel failed", description: err?.message });
    }
  };

  const isRunning =
    activeWorkflow?.status === "queued" || activeWorkflow?.status === "running";
  const verification = activeResult?.verification;
  const comparisonRows = activeResult?.comparison_table || [];

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-ink">
            <Workflow className="w-5 h-5 text-accent" strokeWidth={1.75} />
            <h1 className="text-xl font-semibold tracking-tight">Multi-Agent Intelligence Lab</h1>
          </div>
          <p className="text-xs text-ink-secondary mt-1">
            Orchestrator routes tasks to specialised Extraction, OCR, Research, Analysis, Summarization, Comparison, and Verification agents.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onOpenUpload}>
          <Upload className="w-3.5 h-3.5" />
          <span>Upload Document</span>
        </Button>
      </div>

      {/* Composer + Document Picker */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-surface border border-hairline rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setTask(preset.task);
                  setExplicitIntent(preset.intent);
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-hairline bg-canvas text-ink-secondary hover:text-ink hover:border-accent/40 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            value={task}
            onChange={(e) => setTask(e.target.value)}
            rows={3}
            placeholder="Describe what you want the agents to do (e.g., Compare these three research papers and identify the best approach)..."
            className="w-full rounded-lg bg-canvas border border-hairline px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-ink-muted">Routing:</label>
              <select
                value={explicitIntent}
                onChange={(e) => setExplicitIntent(e.target.value as WorkflowIntent | "auto")}
                className="h-8 rounded-lg bg-canvas border border-hairline px-2 text-xs text-ink"
              >
                <option value="auto">Auto (Orchestrator)</option>
                <option value="summarize">Summarize</option>
                <option value="compare">Compare</option>
                <option value="analyze">Analyse</option>
                <option value="contradictions">Contradictions</option>
                <option value="research">Research</option>
                <option value="extract">Extract</option>
                <option value="qa">Q&amp;A</option>
              </select>

              {(explicitIntent === "summarize" || task.toLowerCase().includes("summar")) && (
                <>
                  <label className="text-ink-muted ml-1">Mode:</label>
                  <select
                    value={summaryMode}
                    onChange={(e) => setSummaryMode(e.target.value as SummaryMode)}
                    className="h-8 rounded-lg bg-canvas border border-hairline px-2 text-xs text-ink"
                  >
                    {SUMMARY_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isRunning && (
                <Button size="sm" variant="secondary" onClick={handleCancelWorkflow}>
                  <Square className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </Button>
              )}
              <Button size="sm" onClick={handleRunWorkflow} disabled={submitting || isRunning}>
                {submitting || isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>{isRunning ? "Running..." : "Run Workflow"}</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Document Selection */}
        <div className="bg-surface border border-hairline rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Scope Documents ({selectedDocIds.length === 0 ? "All" : selectedDocIds.length})
            </h2>
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="text-[11px] text-accent hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          {documents.length === 0 ? (
            <div className="text-xs text-ink-muted py-4 text-center">
              No documents uploaded yet. Upload PDF, DOCX, or TXT files to begin.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {documents.map((doc) => {
                const checked = selectedDocIds.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? "border-accent/50 bg-accent-soft text-ink"
                        : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDoc(doc.id)}
                      className="rounded border-hairline accent-accent"
                    />
                    <FileText className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
                    <span className="truncate flex-1">{doc.display_name}</span>
                    <span className="text-[10px] font-mono text-ink-muted uppercase">
                      {doc.status}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Live Workflow Progress */}
      {activeWorkflow && (
        <div className="bg-surface border border-hairline rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Execution Progress — <span className="text-accent">{activeWorkflow.current_step}</span>
              </h2>
              <p className="text-[11px] text-ink-muted">
                Intent: <span className="font-mono">{activeWorkflow.intent}</span> · Status:{" "}
                <span className="font-mono capitalize">{activeWorkflow.status}</span> · ID:{" "}
                <span className="font-mono">{activeWorkflow.workflow_id.slice(0, 8)}</span>
              </p>
            </div>
            {activeWorkflow.error_message && (
              <div className="flex items-center gap-1.5 text-xs text-[var(--danger)] bg-red-500/10 px-2.5 py-1 rounded-lg">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{activeWorkflow.error_message}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {activeWorkflow.agent_statuses.map((step) => {
              const ui = statusBadge(step.status);
              return (
                <div
                  key={step.agent}
                  className="p-3 rounded-lg bg-canvas border border-hairline space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-medium text-ink truncate">
                      {ui.icon}
                      <span className="truncate">{step.label}</span>
                    </span>
                    <span
                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${ui.pill}`}
                    >
                      {ui.text}
                    </span>
                  </div>
                  {(step.message || step.error) && (
                    <p className="text-[11px] text-ink-secondary line-clamp-2">
                      {step.error || step.message}
                    </p>
                  )}
                  {typeof step.duration_ms === "number" && (
                    <p className="text-[10px] font-mono text-ink-muted">{step.duration_ms} ms</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Results */}
      {activeResult && (
        <div className="space-y-4">
          {/* Answer + Verification Banner */}
          <div className="bg-surface border border-hairline rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Final Verified Response</h2>
              {verification && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border ${
                    verification.verified
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
                  }`}
                >
                  {verification.verified ? (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  )}
                  Groundedness {(verification.groundedness_score * 100).toFixed(0)}% ·{" "}
                  {verification.valid_citations}/{verification.total_citations_checked} citations valid
                </span>
              )}
            </div>

            <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
              {activeResult.final_answer || "No answer was generated."}
            </div>

            {activeResult.warnings.length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 space-y-1">
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Notes &amp; Warnings
                </p>
                {activeResult.warnings.map((w, i) => (
                  <p key={i} className="text-[11px] text-ink-secondary">
                    • {w}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Comparison Table */}
          {comparisonRows.length > 0 && (
            <div className="bg-surface border border-hairline rounded-xl p-5 space-y-3 overflow-x-auto">
              <h3 className="text-sm font-semibold text-ink">Comparison Matrix</h3>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-hairline text-left text-ink-muted">
                    <th className="py-2 pr-3 font-medium">Dimension</th>
                    <th className="py-2 pr-3 font-medium">Document Values</th>
                    <th className="py-2 font-medium">Assessment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {comparisonRows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-3 font-medium text-ink align-top">{row.dimension}</td>
                      <td className="py-2.5 pr-3 text-ink-secondary align-top space-y-1">
                        {Object.entries(row.values || {}).map(([docName, val]) => (
                          <div key={docName}>
                            <span className="font-medium text-ink">{docName}:</span> {val}
                          </div>
                        ))}
                      </td>
                      <td className="py-2.5 text-ink-secondary align-top">{row.assessment}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Analysis Facts vs Interpretations */}
          {activeResult.analysis &&
            ((activeResult.analysis.facts?.length ?? 0) > 0 ||
              (activeResult.analysis.interpretations?.length ?? 0) > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-surface border border-hairline rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Verified Facts
                  </h3>
                  <ul className="space-y-1.5 text-xs text-ink-secondary">
                    {(activeResult.analysis.facts || []).map((f: any, i: number) => (
                      <li key={i}>• {typeof f === "string" ? f : f.statement}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-surface border border-hairline rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Interpretations &amp; Patterns
                  </h3>
                  <ul className="space-y-1.5 text-xs text-ink-secondary">
                    {(activeResult.analysis.interpretations || []).map((item: string, i: number) => (
                      <li key={`int-${i}`}>• {item}</li>
                    ))}
                    {(activeResult.analysis.patterns || []).map((item: string, i: number) => (
                      <li key={`pat-${i}`}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

          {/* Traceable Citations */}
          {activeResult.citations.length > 0 && (
            <div className="bg-surface border border-hairline rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-ink">
                Verified Source Citations ({activeResult.citations.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeResult.citations.map((cite, idx) => (
                  <button
                    key={`${cite.document_id}-${cite.chunk_id}-${idx}`}
                    type="button"
                    onClick={() => onSelectDoc(cite.document_id)}
                    className="text-left p-3 rounded-lg bg-canvas border border-hairline hover:border-accent/40 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink truncate">
                        {cite.document_name || `Document #${cite.document_id}`}
                      </span>
                      <span className="text-[10px] font-mono text-ink-muted shrink-0">
                        {cite.page_number ? `p.${cite.page_number}` : "N/A"}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-secondary line-clamp-3">
                      {cite.supporting_excerpt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent Workflows */}
      {history.length > 0 && (
        <div className="bg-surface border border-hairline rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <History className="w-3.5 h-3.5" />
            <span>Recent Agent Runs</span>
          </div>
          <div className="divide-y divide-hairline">
            {history.slice(0, 6).map((item) => (
              <button
                key={item.workflow_id}
                type="button"
                onClick={() => loadResult(item.workflow_id)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-raised px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink truncate">{item.task}</p>
                  <p className="text-[11px] text-ink-muted font-mono">
                    {item.intent} · {item.plan.join(" → ")}
                  </p>
                </div>
                <span className="text-[11px] font-mono capitalize text-ink-secondary shrink-0">
                  {item.status}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
