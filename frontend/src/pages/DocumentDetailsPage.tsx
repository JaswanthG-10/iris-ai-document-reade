import React, { useState, useEffect } from "react";
import {
  FileText,
  Send,
  ArrowLeft,
  Clock,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Layers,
  BookOpen,
  Hash,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  AlignLeft
} from "lucide-react";
import type { Document, Message, DocumentSummaryResponse, SummaryStyle } from "../types";
import {
  Button,
  Card,
  StatusBadge,
  FileTypeBadge,
  Skeleton,
  ErrorStateBlock
} from "../components/ui/DesignSystem";
import { RAGSummaryReport } from "../components/ui/RAGSummaryReport";
import { chatApi, docApi } from "../services/api";
import { useCollections } from "../context/CollectionsContext";
import { useToast } from "../context/ToastContext";

interface DocumentDetailsPageProps {
  document: Document;
  onBack: () => void;
  onOpenChatWithDoc?: (docId: number, initialQuery?: string) => void;
  onDeleteDoc?: (docId: number) => void;
  onDocumentUpdated?: () => void;
}

export const DocumentDetailsPage: React.FC<DocumentDetailsPageProps> = ({
  document: initialDoc,
  onBack,
  onOpenChatWithDoc,
  onDeleteDoc,
  onDocumentUpdated
}) => {
  const { collections, docCollections, assignDocToCollection } = useCollections();
  const { toast } = useToast();

  const [doc, setDoc] = useState<Document>(initialDoc);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [activePage, setActivePage] = useState(1);
  const [queryInput, setQueryInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isQuerying, setIsQuerying] = useState(false);
  const [convId, setConvId] = useState<number | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<number, boolean>>({});

  // Full-Document Hierarchical Summary State
  const [summaryStyle, setSummaryStyle] = useState<SummaryStyle>("Executive");
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryReport, setSummaryReport] = useState<DocumentSummaryResponse | null>(null);

  useEffect(() => {
    let mounted = true;
    const fetchDetails = async () => {
      setLoadingDetails(true);
      try {
        const detailed = await docApi.getById(initialDoc.id);
        if (mounted) setDoc(detailed);
      } catch (err) {
        console.error("Failed loading full document details:", err);
      } finally {
        if (mounted) setLoadingDetails(false);
      }
    };
    fetchDetails();
    setConvId(null);
    setMessages([]);
    setSummaryReport(null);
    setSummaryError(null);
    return () => {
      mounted = false;
    };
  }, [initialDoc.id]);

  const handleRetryProcessing = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const updated = await docApi.retry(doc.id);
      setDoc(updated);
      if (onDocumentUpdated) onDocumentUpdated();
      if (updated.status === "Ready") {
        toast({ variant: "success", title: "Document processed", description: updated.display_name });
      } else {
        toast({
          variant: "error",
          title: "Processing failed",
          description: updated.error_message || "Check pipeline stage errors."
        });
      }
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Retry failed",
        description: err?.message || "Could not reprocess document."
      });
    } finally {
      setRetrying(false);
    }
  };

  const handleGenerateSummary = async () => {
    if (doc.status !== "Ready" || summarizing) return;
    setSummarizing(true);
    setSummaryError(null);
    try {
      const report = await docApi.summarize(doc.id, summaryStyle);
      setSummaryReport(report);
    } catch (err: any) {
      const msg = err?.message || "Failed to generate document summary.";
      setSummaryError(msg);
      toast({ variant: "error", title: "Summary failed", description: msg });
    } finally {
      setSummarizing(false);
    }
  };

  const submitQuery = async (textToRun: string) => {
    if (!textToRun.trim() || isQuerying || doc.status !== "Ready") return;

    const userText = textToRun.trim();
    setQueryInput("");
    setIsQuerying(true);

    let activeConv = convId;
    const tempUserId = Date.now();
    const userMsg: Message = {
      id: tempUserId,
      conversation_id: activeConv || 0,
      role: "user",
      content: userText,
      model_name: null,
      created_at: new Date().toISOString()
    };

    setMessages((prev) => [...prev, userMsg]);

    try {
      if (!activeConv) {
        const conv = await chatApi.createConversation(`Viewer: ${doc.display_name}`);
        activeConv = conv.id;
        setConvId(conv.id);
      }

      const reply = await chatApi.submitQuestion(activeConv, userText, [doc.id]);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserId),
        { ...userMsg, conversation_id: activeConv! },
        reply
      ]);
      if (reply.sources && reply.sources[0]?.page_number) {
        setActivePage(reply.sources[0].page_number);
      }
    } catch (err: any) {
      const errMsg: Message = {
        id: Date.now() + 1,
        conversation_id: activeConv || 0,
        role: "assistant",
        content: `Error querying document: ${err.message || "Service unreachable"}`,
        model_name: null,
        created_at: new Date().toISOString()
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsQuerying(false);
    }
  };

  const handleSendQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery(queryInput);
  };

  const formatSize = (bytes: number) =>
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  const totalPages = doc.page_count || 1;
  const assignedColId = docCollections[doc.id] || "";

  const retrievedExcerptsOnPage = messages
    .flatMap((m) => m.sources || [])
    .filter((s) => (s.page_number || 1) === activePage);

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-5 sm:p-8 font-sans text-ink">
      {/* Top Navigation & Document Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-hairline">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Button variant="secondary" size="sm" onClick={onBack} className="shrink-0">
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
            <span>Back</span>
          </Button>
          <div className="h-5 w-px bg-hairline hidden sm:block shrink-0" />
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <FileTypeBadge fileType={doc.file_type} />
              <h1 className="text-lg sm:text-xl font-semibold text-ink truncate">
                {doc.display_name}
              </h1>
            </div>
            <p className="text-xs text-ink-muted font-mono truncate">
              {doc.original_name || doc.display_name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <StatusBadge status={doc.status} showBackendStage />

          {doc.status === "Failed" && (
            <Button size="sm" onClick={handleRetryProcessing} isLoading={retrying}>
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Retry processing</span>
            </Button>
          )}

          <select
            value={assignedColId}
            aria-label="Assign collection"
            onChange={(e) => {
              assignDocToCollection(doc.id, e.target.value || null);
              const colName = collections.find((c) => c.id === e.target.value)?.name;
              toast({
                variant: "info",
                title: e.target.value ? `Assigned to ${colName}` : "Removed from collection"
              });
            }}
            className="h-8 px-2.5 rounded-lg bg-surface border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
          >
            <option value="">No collection</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {onOpenChatWithDoc && doc.status === "Ready" && (
            <Button size="sm" onClick={() => onOpenChatWithDoc(doc.id)}>
              <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Open in AI Assistant</span>
            </Button>
          )}

          {onDeleteDoc && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onDeleteDoc(doc.id)}
              className="text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Delete</span>
            </Button>
          )}
        </div>
      </div>

      {/* Processing Error Banner */}
      {doc.status === "Failed" && doc.error_message && (
        <div className="p-4 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/25 flex items-start justify-between gap-4 text-xs">
          <div className="flex items-start gap-2.5 text-[var(--danger)]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="space-y-1">
              <p className="font-semibold">Document processing failed</p>
              <p className="text-ink-secondary">{doc.error_message}</p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={handleRetryProcessing} isLoading={retrying}>
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Metadata, Pipeline History, Summary & Page Explorer */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
                <Layers className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                <span>Document properties</span>
              </h2>
              <span className="text-xs text-ink-muted flex items-center gap-1.5 font-mono">
                <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                {new Date(doc.created_at).toLocaleString()}
              </span>
            </div>

            {loadingDetails ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-16" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                  <span className="text-[11px] text-ink-muted block">File size</span>
                  <span className="font-mono text-sm font-medium text-ink tabular-nums">
                    {formatSize(doc.size_bytes)}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                  <span className="text-[11px] text-ink-muted block">Pages indexed</span>
                  <span className="font-mono text-sm font-medium text-ink tabular-nums">
                    {doc.page_count || "—"}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                  <span className="text-[11px] text-ink-muted block">Format</span>
                  <span className="font-mono text-sm font-medium text-ink uppercase">
                    {doc.file_type || "pdf"}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                  <span className="text-[11px] text-ink-muted block">Content hash</span>
                  <span
                    className="font-mono text-xs font-medium text-ink truncate block"
                    title={doc.content_hash}
                  >
                    {doc.content_hash ? `${doc.content_hash.slice(0, 12)}…` : "—"}
                  </span>
                </div>
              </div>
            )}

            {doc.jobs && doc.jobs.length > 0 && (
              <div className="pt-2 border-t border-hairline space-y-2">
                <span className="text-xs font-medium text-ink-secondary block">
                  Processing pipeline stages
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {doc.jobs.map((job) => (
                    <div
                      key={job.id}
                      title={job.error_message || job.status}
                      className="px-3 py-2 rounded-lg bg-canvas border border-hairline flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-ink truncate">{job.stage}</span>
                      {job.status === "Completed" ? (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-[var(--positive)] shrink-0"
                          strokeWidth={2}
                        />
                      ) : job.status === "Failed" ? (
                        <AlertCircle
                          className="w-3.5 h-3.5 text-[var(--danger)] shrink-0"
                          strokeWidth={2}
                        />
                      ) : (
                        <Loader2
                          className="w-3.5 h-3.5 text-accent animate-spin shrink-0"
                          strokeWidth={2}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Full-Document Hierarchical Summary Card */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <AlignLeft className="w-4 h-4 text-accent" strokeWidth={1.5} />
                  <span>Full-document summary</span>
                </h3>
                <p className="text-xs text-ink-muted">
                  Hierarchical map-reduce synthesis across all pages with validated citations
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={summaryStyle}
                  onChange={(e) => setSummaryStyle(e.target.value as SummaryStyle)}
                  aria-label="Summary style"
                  disabled={doc.status !== "Ready" || summarizing}
                  className="h-8 px-2.5 rounded-lg bg-canvas border border-hairline text-xs text-ink outline-none focus:border-accent"
                >
                  <option value="Executive">Executive</option>
                  <option value="Bullet">Bullet</option>
                  <option value="Academic">Academic</option>
                  <option value="Business">Business</option>
                  <option value="One-line">One-line</option>
                </select>
                <Button
                  size="sm"
                  onClick={handleGenerateSummary}
                  disabled={doc.status !== "Ready" || summarizing}
                  isLoading={summarizing}
                >
                  <span>{summaryReport ? "Regenerate summary" : "Generate summary"}</span>
                </Button>
              </div>
            </div>

            {doc.status !== "Ready" ? (
              <p className="text-xs text-ink-muted py-2">
                Document must be in Ready status before a summary can be generated.
              </p>
            ) : summarizing ? (
              <div className="p-6 rounded-xl bg-canvas border border-hairline flex items-center justify-center gap-2.5 text-xs text-ink-secondary">
                <Loader2 className="w-4 h-4 text-accent animate-spin" />
                <span>Summarizing all pages and validating citations...</span>
              </div>
            ) : summaryError ? (
              <ErrorStateBlock
                title="Summary generation failed"
                message={summaryError}
                onRetry={handleGenerateSummary}
              />
            ) : summaryReport ? (
              <RAGSummaryReport report={summaryReport} />
            ) : (
              <p className="text-xs text-ink-secondary">
                Click <strong>Generate summary</strong> to process every chunk of this document via map-reduce summarization.
              </p>
            )}
          </Card>

          {/* Page Passage Viewer */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-accent" strokeWidth={1.5} />
                <span>Document viewer · Page {activePage}</span>
              </h3>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => submitQuery(`Summarize key points on page ${activePage} of this document.`)}
                  disabled={isQuerying || doc.status !== "Ready"}
                >
                  Query page {activePage}
                </Button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activePage <= 1}
                    onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline disabled:opacity-40 text-ink-secondary hover:text-ink transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                  <span className="text-xs font-mono text-ink-secondary tabular-nums px-1.5">
                    {activePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={activePage >= totalPages}
                    onClick={() => setActivePage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                    className="h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline disabled:opacity-40 text-ink-secondary hover:text-ink transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-canvas border border-hairline min-h-[200px] space-y-4">
              <div className="flex items-center justify-between text-xs border-b border-hairline pb-2.5">
                <span className="font-mono font-medium text-accent">
                  Page {activePage} of {totalPages}
                </span>
                <span className="text-ink-muted flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
                  {doc.status === "Ready" ? "Vector indexed" : doc.status}
                </span>
              </div>

              {retrievedExcerptsOnPage.length > 0 ? (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-ink-secondary">
                    Retrieved passages from Page {activePage}:
                  </p>
                  {retrievedExcerptsOnPage.map((src, i) => (
                    <div
                      key={`${src.id}-${i}`}
                      className="p-3.5 rounded-lg bg-surface border border-hairline text-[13px] text-ink leading-relaxed border-l-2 border-l-accent"
                    >
                      {src.supporting_excerpt}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2 text-[13px] text-ink-secondary leading-relaxed">
                  <p>
                    <strong className="text-ink font-medium">{doc.display_name}</strong>{" "}
                    {doc.status === "Ready"
                      ? "is indexed at page-level granularity in your vector workspace."
                      : `is currently in ${doc.status} status.`}
                  </p>
                  {doc.status === "Ready" && (
                    <p>
                      Ask a question in the Scoped Q&A panel on the right—or click{" "}
                      <span className="font-medium text-ink">Query page {activePage}</span> above—to surface matching passages and citations.
                    </p>
                  )}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Right Column: Scoped Document Q&A */}
        <div>
          <Card className="p-4 flex flex-col h-[580px] justify-between">
            <div className="space-y-2 pb-3 border-b border-hairline">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">Scoped Q&A</h3>
                <span className="text-[11px] font-mono text-accent bg-accent-soft px-2 py-0.5 rounded">
                  1 doc
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["Key takeaways", "Action items", "Important dates"].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isQuerying || doc.status !== "Ready"}
                    onClick={() => submitQuery(`What are the ${chip.toLowerCase()} in this document?`)}
                    className="px-2 py-1 rounded-md bg-canvas border border-hairline hover:border-[var(--border-strong)] text-[11px] text-ink-secondary hover:text-ink transition-colors disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 py-4 pr-1 text-[13px]">
              {messages.length === 0 && !isQuerying && (
                <div className="p-4 rounded-lg bg-canvas border border-hairline text-xs text-ink-secondary">
                  {doc.status === "Ready"
                    ? `Scoped Q&A ready for ${doc.display_name}. Ask any question to inspect retrieved excerpts and page citations.`
                    : `Scoped Q&A is unavailable while document status is ${doc.status}.`}
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-lg border ${
                    m.role === "user"
                      ? "bg-accent text-accent-fg border-transparent ml-6"
                      : "bg-canvas text-ink border-hairline mr-2"
                  }`}
                >
                  <div
                    className={`text-[10px] font-medium uppercase tracking-wider mb-1 ${
                      m.role === "user" ? "text-accent-fg/80" : "text-ink-muted"
                    }`}
                  >
                    {m.role === "user" ? "You" : "Iris AI"}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>

                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-hairline space-y-1.5">
                      {m.sources.map((s, idx) => {
                        const isExp = !!expandedSources[s.id];
                        return (
                          <div
                            key={idx}
                            className="p-2 rounded bg-surface border border-hairline text-[11px] space-y-1"
                          >
                            <div className="flex items-center justify-between font-mono text-accent tabular-nums">
                              <button
                                type="button"
                                onClick={() => s.page_number && setActivePage(s.page_number)}
                                className="inline-flex items-center gap-1 hover:underline"
                              >
                                <Hash className="w-3 h-3" strokeWidth={1.5} />
                                <span>Page {s.page_number ?? "—"}</span>
                              </button>
                              <span>
                                {s.relevance_score != null
                                  ? `${Math.round(s.relevance_score * 100)}%`
                                  : "N/A"}
                              </span>
                            </div>
                            <p
                              className={`text-ink-secondary leading-relaxed ${
                                isExp ? "" : "line-clamp-2"
                              }`}
                            >
                              "{s.supporting_excerpt}"
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSources((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                              }
                              className="inline-flex items-center gap-0.5 text-[10px] text-accent font-medium"
                            >
                              {isExp ? (
                                <>
                                  <ChevronUp className="w-3 h-3" /> Less
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-3 h-3" /> Context
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

              {isQuerying && (
                <div className="p-3 rounded-lg bg-canvas border border-hairline text-xs text-ink-secondary flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />
                  <span>Retrieving passages from {doc.display_name}...</span>
                </div>
              )}
            </div>

            <form onSubmit={handleSendQuery} className="pt-3 border-t border-hairline flex items-center gap-2">
              <input
                type="text"
                disabled={doc.status !== "Ready" || isQuerying}
                placeholder={
                  doc.status === "Ready" ? "Ask about this document..." : "Document not Ready"
                }
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                className="flex-1 h-9 px-3 text-[13px] rounded-lg bg-canvas border border-hairline text-ink placeholder-ink-muted focus:outline-none focus:border-accent disabled:opacity-50"
              />
              <Button
                type="submit"
                size="sm"
                disabled={isQuerying || !queryInput.trim() || doc.status !== "Ready"}
                aria-label="Send query"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
};
