import React, { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Upload,
  ArrowRight,
  MessageSquare,
  HardDrive,
  BookOpen,
  Send,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FolderOpen,
  Eye
} from "lucide-react";
import { chatApi } from "../services/api";
import type { Document, Conversation, NavigationTab } from "../types";
import { useAuth } from "../context/AuthContext";
import { useCollections } from "../context/CollectionsContext";
import {
  Button,
  Card,
  StatusBadge,
  FileTypeBadge,
  Skeleton,
  EmptyStateBlock,
  ErrorStateBlock,
  normalizeDocStatus
} from "../components/ui/DesignSystem";

interface DashboardPageProps {
  documents: Document[];
  loadingDocs: boolean;
  docsError?: string | null;
  onRetryDocs?: () => void;
  onOpenUpload: () => void;
  onSelectDoc: (id: number) => void;
  onNavigateTab: (tab: NavigationTab, query?: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  documents,
  loadingDocs,
  docsError,
  onRetryDocs,
  onOpenUpload,
  onSelectDoc,
  onNavigateTab
}) => {
  const { user } = useAuth();
  const { getDocCollection } = useCollections();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [askInput, setAskInput] = useState("");

  useEffect(() => {
    let mounted = true;
    const loadConversations = async () => {
      try {
        const data = await chatApi.listConversations();
        if (mounted) setConversations(data);
      } catch (err) {
        console.error("Failed loading conversations:", err);
      } finally {
        if (mounted) setLoadingConvs(false);
      }
    };
    loadConversations();
    return () => {
      mounted = false;
    };
  }, []);

  const firstName = user?.name?.split(" ")[0] || "there";

  const statusCounts = useMemo(() => {
    const counts = { ready: 0, processing: 0, failed: 0 };
    for (const d of documents) {
      const s = normalizeDocStatus(d.status);
      if (s === "Ready") counts.ready += 1;
      else if (s === "Failed") counts.failed += 1;
      else counts.processing += 1;
    }
    return counts;
  }, [documents]);

  const totalPages = useMemo(
    () => documents.reduce((acc, d) => acc + (d.page_count || 0), 0),
    [documents]
  );

  const totalBytes = useMemo(
    () => documents.reduce((acc, d) => acc + (d.size_bytes || 0), 0),
    [documents]
  );

  const storageDisplay =
    totalBytes >= 1024 * 1024
      ? `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(0, Math.round(totalBytes / 1024))} KB`;

  const storageQuotaPercent = Math.min(100, Math.round((totalBytes / (500 * 1024 * 1024)) * 100));

  const recentDocs = useMemo(() => documents.slice(0, 6), [documents]);

  const workspaceActivity = useMemo(() => {
    const events: Array<{
      id: string;
      type: "upload" | "chat";
      title: string;
      meta: string;
      timestamp: number;
      docId?: number;
    }> = [];

    for (const d of documents.slice(0, 6)) {
      events.push({
        id: `doc-${d.id}`,
        type: "upload",
        title: d.display_name,
        meta:
          normalizeDocStatus(d.status) === "Ready"
            ? "Indexed and ready for citations"
            : `Status: ${normalizeDocStatus(d.status)}`,
        timestamp: new Date(d.created_at).getTime(),
        docId: d.id
      });
    }

    for (const c of conversations.slice(0, 5)) {
      events.push({
        id: `conv-${c.id}`,
        type: "chat",
        title: c.title,
        meta: "AI Assistant conversation updated",
        timestamp: new Date(c.updated_at || c.created_at).getTime()
      });
    }

    return events.sort((a, b) => b.timestamp - a.timestamp).slice(0, 6);
  }, [documents, conversations]);

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = askInput.trim();
    if (!trimmed) return;
    onNavigateTab("chat", trimmed);
  };

  const quickPrompts = [
    "Provide an executive summary across my uploaded documents",
    "Extract all action items, owners, and key deadlines",
    "Compare key terms and differences across ready documents"
  ];

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric"
      });
    } catch {
      return "—";
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-7xl mx-auto p-5 sm:p-8 space-y-6 font-sans text-ink"
    >
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            Welcome back, {firstName}
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Monitor document ingestion, browse indexed pages, and query your knowledge base with verified citations.
          </p>
        </div>

        <Button onClick={onOpenUpload} size="lg" className="shrink-0 self-start sm:self-auto">
          <Upload className="w-4 h-4" strokeWidth={1.75} />
          <span>Upload Documents</span>
        </Button>
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Documents</span>
            <FileText className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
          </div>
          {loadingDocs ? (
            <Skeleton className="h-7 w-16" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {documents.length}
            </div>
          )}
          <div className="text-[11px] text-ink-muted tabular-nums">
            {statusCounts.ready} ready · {statusCounts.processing} in pipeline
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Indexed pages</span>
            <BookOpen className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
          </div>
          {loadingDocs ? (
            <Skeleton className="h-7 w-20" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {totalPages.toLocaleString()}
            </div>
          )}
          <div className="text-[11px] text-ink-muted">
            Chunked for vector retrieval
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">AI conversations</span>
            <MessageSquare className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
          </div>
          {loadingConvs ? (
            <Skeleton className="h-7 w-14" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {conversations.length}
            </div>
          )}
          <div className="text-[11px] text-ink-muted">
            Citation-grounded Q&A threads
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Storage usage</span>
            <HardDrive className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
          </div>
          {loadingDocs ? (
            <Skeleton className="h-7 w-20" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {storageDisplay}
            </div>
          )}
          <div className="space-y-1">
            <div className="w-full h-1.5 bg-raised rounded-full overflow-hidden">
              <div
                className="h-full bg-accent rounded-full transition-all duration-300"
                style={{ width: `${Math.max(totalBytes > 0 ? 4 : 0, storageQuotaPercent)}%` }}
              />
            </div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {storageQuotaPercent}% of 500 MB workspace
            </div>
          </div>
        </Card>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Recent Documents Table */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">Recent documents</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Latest uploaded files and their indexing status
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab("library")}
                className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>

            {loadingDocs ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-4">
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-5 w-20" />
                    <Skeleton className="h-5 w-16" />
                  </div>
                ))}
              </div>
            ) : docsError ? (
              <div className="p-6">
                <ErrorStateBlock message={docsError} onRetry={onRetryDocs} />
              </div>
            ) : recentDocs.length === 0 ? (
              <div className="p-6">
                <EmptyStateBlock
                  icon={FolderOpen}
                  title="Your document library is empty"
                  description="Upload a PDF, DOCX, or TXT file to extract text, index pages, and ask citation-backed questions."
                  actionLabel="Upload Documents"
                  onAction={onOpenUpload}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-hairline bg-canvas/60 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 px-5">Document</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Collection</th>
                      <th className="py-2.5 px-3 text-right hidden md:table-cell">Pages</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Uploaded</th>
                      <th className="py-2.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline text-[13px]">
                    {recentDocs.map((doc) => {
                      const col = getDocCollection(doc.id);
                      return (
                        <tr
                          key={doc.id}
                          onClick={() => onSelectDoc(doc.id)}
                          className="hover:bg-raised/50 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileTypeBadge fileType={doc.file_type} />
                              <span
                                className="font-medium text-ink truncate max-w-[180px] sm:max-w-[240px]"
                                title={doc.display_name}
                              >
                                {doc.display_name}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 hidden sm:table-cell">
                            {col ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-raised border border-hairline text-[11px] text-ink-secondary truncate max-w-[130px]">
                                {col.name}
                              </span>
                            ) : (
                              <span className="text-xs text-ink-muted">Unassigned</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums hidden md:table-cell">
                            {doc.page_count || "—"}
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge status={doc.status} />
                          </td>
                          <td className="py-3 px-3 text-xs text-ink-muted tabular-nums hidden sm:table-cell whitespace-nowrap">
                            {formatDate(doc.created_at)}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectDoc(doc.id);
                              }}
                              aria-label={`Inspect ${doc.display_name}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                              <span className="hidden sm:inline">View</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Document Processing Status Breakdown */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">Document processing status</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Pipeline health across extraction, chunking, and vector indexing
                </p>
              </div>
              <span className="text-xs font-mono text-ink-secondary tabular-nums">
                {documents.length > 0
                  ? `${Math.round((statusCounts.ready / documents.length) * 100)}% indexed`
                  : "0% indexed"}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-raised overflow-hidden flex">
              {documents.length > 0 && (
                <>
                  <div
                    className="h-full bg-[var(--positive)] transition-all duration-300"
                    style={{ width: `${(statusCounts.ready / documents.length) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[var(--warning)] transition-all duration-300"
                    style={{ width: `${(statusCounts.processing / documents.length) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[var(--danger)] transition-all duration-300"
                    style={{ width: `${(statusCounts.failed / documents.length) * 100}%` }}
                  />
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="p-3 rounded-lg bg-canvas border border-hairline flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--positive)] shrink-0" strokeWidth={1.75} />
                <div>
                  <div className="text-sm font-semibold text-ink tabular-nums leading-tight">
                    {statusCounts.ready}
                  </div>
                  <div className="text-[11px] text-ink-muted">Ready</div>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-canvas border border-hairline flex items-center gap-2.5">
                <Loader2
                  className={`w-4 h-4 text-[var(--warning)] shrink-0 ${
                    statusCounts.processing > 0 ? "animate-spin" : ""
                  }`}
                  strokeWidth={1.75}
                />
                <div>
                  <div className="text-sm font-semibold text-ink tabular-nums leading-tight">
                    {statusCounts.processing}
                  </div>
                  <div className="text-[11px] text-ink-muted">Processing</div>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-canvas border border-hairline flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[var(--danger)] shrink-0" strokeWidth={1.75} />
                <div>
                  <div className="text-sm font-semibold text-ink tabular-nums leading-tight">
                    {statusCounts.failed}
                  </div>
                  <div className="text-[11px] text-ink-muted">Failed</div>
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Right Column: Ask Your Documents + Workspace Activity */}
        <div className="space-y-6">
          {/* Ask Your Documents Panel */}
          <Card className="p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Ask your documents</h2>
              <p className="text-xs text-ink-muted">
                Start a citation-backed query across {statusCounts.ready} ready{" "}
                {statusCounts.ready === 1 ? "document" : "documents"}
              </p>
            </div>

            <form onSubmit={handleAskSubmit} className="space-y-2.5">
              <textarea
                rows={3}
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleAskSubmit(e);
                  }
                }}
                placeholder="Ask a question about your uploaded files..."
                className="w-full rounded-lg bg-canvas border border-hairline focus:border-accent px-3 py-2.5 text-[13px] text-ink placeholder-ink-muted outline-none resize-none transition-colors"
              />
              <Button
                type="submit"
                size="md"
                disabled={!askInput.trim()}
                className="w-full justify-center"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ask AI Assistant</span>
              </Button>
            </form>

            <div className="pt-2 border-t border-hairline space-y-1.5">
              <div className="text-[11px] font-medium text-ink-muted">Suggested prompts</div>
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onNavigateTab("chat", prompt)}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-ink-secondary hover:text-ink hover:bg-raised border border-transparent hover:border-hairline transition-colors flex items-center justify-between gap-2 group"
                >
                  <span className="line-clamp-1">{prompt}</span>
                  <ArrowRight
                    className="w-3 h-3 text-ink-muted group-hover:text-accent shrink-0"
                    strokeWidth={1.5}
                  />
                </button>
              ))}
            </div>
          </Card>

          {/* Workspace Activity Section */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Workspace activity</h2>
              <Clock className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
            </div>

            {loadingDocs && loadingConvs ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : workspaceActivity.length === 0 ? (
              <p className="text-xs text-ink-muted py-4 text-center">
                No recent activity yet. Upload a document or start a chat thread.
              </p>
            ) : (
              <div className="space-y-3">
                {workspaceActivity.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.type === "upload" && item.docId) {
                        onSelectDoc(item.docId);
                      } else {
                        onNavigateTab("chat");
                      }
                    }}
                    className="w-full flex items-start gap-3 text-left group rounded-lg p-1.5 -mx-1.5 hover:bg-raised/60 transition-colors"
                  >
                    <div className="w-7 h-7 rounded-md bg-canvas border border-hairline flex items-center justify-center shrink-0 mt-0.5 text-ink-muted group-hover:text-accent">
                      {item.type === "upload" ? (
                        <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-ink truncate group-hover:text-accent transition-colors">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">{item.meta}</p>
                    </div>
                    <span className="text-[10px] font-mono text-ink-muted shrink-0 mt-0.5">
                      {new Date(item.timestamp).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric"
                      })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </motion.div>
  );
};
