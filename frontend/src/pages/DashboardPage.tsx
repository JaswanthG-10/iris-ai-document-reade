import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Upload,
  ArrowRight,
  MessageSquare,
  HardDrive,
  BookOpen,
  Send,
  FolderOpen,
  MoreVertical,
  Eye,
  Trash2,
  RotateCcw,
  AlignLeft,
  Search,
  Plus
} from "lucide-react";
import { chatApi, docApi } from "../services/api";
import type { Document, Conversation, NavigationTab } from "../types";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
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
  onDeleteDoc: (id: number) => void;
  onOpenSummaries: () => void;
  onNavigateTab: (tab: NavigationTab, query?: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  documents,
  loadingDocs,
  docsError,
  onRetryDocs,
  onOpenUpload,
  onSelectDoc,
  onDeleteDoc,
  onOpenSummaries,
  onNavigateTab
}) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [askInput, setAskInput] = useState("");
  const [openMenuDocId, setOpenMenuDocId] = useState<number | null>(null);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuDocId(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const firstName = user?.name?.split(" ")[0] || "there";
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }, []);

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
  const hasReadyDocs = statusCounts.ready > 0;

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = askInput.trim();
    if (!trimmed || !hasReadyDocs) return;
    onNavigateTab("chat", trimmed);
  };

  const handleRetryDoc = async (doc: Document) => {
    setOpenMenuDocId(null);
    if (retryingId !== null) return;
    setRetryingId(doc.id);
    try {
      const updated = await docApi.retry(doc.id);
      if (onRetryDocs) onRetryDocs();
      if (updated.status === "Ready") {
        toast({ variant: "success", title: "Document ready", description: doc.display_name });
      } else {
        toast({
          variant: "error",
          title: "Processing failed",
          description: updated.error_message || "Document failed processing."
        });
      }
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Retry failed",
        description: err?.message || "Could not retry document processing."
      });
    } finally {
      setRetryingId(null);
    }
  };

  const suggestedPrompts = [
    "Generate an executive summary.",
    "Extract important action items.",
    "Identify key findings.",
    "Compare information across documents."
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

  const quickActions = [
    {
      label: "Upload Documents",
      icon: Upload,
      onClick: onOpenUpload
    },
    {
      label: "Start a Conversation",
      icon: Plus,
      onClick: () => onNavigateTab("chat")
    },
    {
      label: "View Summaries",
      icon: AlignLeft,
      onClick: onOpenSummaries
    },
    {
      label: "Search Documents",
      icon: Search,
      onClick: () => onNavigateTab("search")
    }
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-7xl mx-auto p-5 sm:p-8 space-y-6 font-sans text-ink"
    >
      {/* C. Welcome Section */}
      <Card className="relative overflow-hidden p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6 bg-surface">
        {/* Subtle periwinkle corner wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-72 bg-gradient-to-l from-accent-soft/70 to-transparent hidden md:block"
        />

        <div className="relative z-10 space-y-3 max-w-xl">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
              {greeting}, {firstName}!
            </h1>
            <p className="text-[13.5px] text-ink-secondary">
              Manage your documents, explore insights, and find the information you need.
            </p>
          </div>

          <div className="pt-1">
            <Button onClick={onOpenUpload} size="lg">
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              <span>Upload Documents</span>
            </Button>
          </div>
        </div>

        {/* Subtle geometric document emblem */}
        <div
          aria-hidden="true"
          className="relative z-10 hidden md:flex items-center justify-center pr-4 shrink-0"
        >
          <div className="relative w-28 h-24">
            <div className="absolute right-0 top-1 w-16 h-20 rounded-xl bg-accent/90 shadow-sm rotate-6" />
            <div className="absolute right-4 top-0 w-[72px] h-[88px] rounded-xl bg-surface border border-hairline shadow-[var(--shadow-card)] p-3 flex flex-col justify-center gap-1.5 -rotate-3">
              <div className="h-1.5 w-10 rounded-full bg-accent-secondary/50" />
              <div className="h-1.5 w-12 rounded-full bg-raised" />
              <div className="h-1.5 w-8 rounded-full bg-raised" />
              <div className="h-1.5 w-11 rounded-full bg-raised" />
            </div>
          </div>
        </div>
      </Card>

      {/* D. Four Compact Statistics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Total Documents</span>
            <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent-ink flex items-center justify-center">
              <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
            </span>
          </div>
          {loadingDocs ? (
            <Skeleton className="h-7 w-16" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {documents.length}
            </div>
          )}
          <div className="text-[11px] text-ink-muted tabular-nums">
            {statusCounts.ready} ready · {statusCounts.failed} failed
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Indexed Pages</span>
            <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent-ink flex items-center justify-center">
              <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
            </span>
          </div>
          {loadingDocs ? (
            <Skeleton className="h-7 w-20" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {totalPages.toLocaleString()}
            </div>
          )}
          <div className="text-[11px] text-ink-muted">
            Extracted across uploaded files
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">AI Conversations</span>
            <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent-ink flex items-center justify-center">
              <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.75} />
            </span>
          </div>
          {loadingConvs ? (
            <Skeleton className="h-7 w-14" />
          ) : (
            <div className="text-2xl font-semibold text-ink tracking-tight tabular-nums leading-none">
              {conversations.length}
            </div>
          )}
          <div className="text-[11px] text-ink-muted">
            Grounded Q&A threads
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Storage Used</span>
            <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent-ink flex items-center justify-center">
              <HardDrive className="w-3.5 h-3.5" strokeWidth={1.75} />
            </span>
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
                className="h-full bg-accent-secondary rounded-full transition-all duration-300"
                style={{ width: `${Math.max(totalBytes > 0 ? 4 : 0, storageQuotaPercent)}%` }}
              />
            </div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {storageQuotaPercent}% of 500 MB workspace
            </div>
          </div>
        </Card>
      </div>

      {/* Main Content Grid: Recent Documents + AI Quick Panel & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* E. Recent Documents (Main Focus) */}
        <div className="lg:col-span-2">
          <Card className="overflow-visible">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">Recent Documents</h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Latest uploaded files, page counts, and indexing status
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab("library")}
                className="text-xs font-medium text-accent-ink hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>

            {loadingDocs ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 flex-1">
                      <Skeleton className="w-9 h-9" />
                      <div className="space-y-1.5 flex-1">
                        <Skeleton className="h-4 w-48" />
                        <Skeleton className="h-3 w-32" />
                      </div>
                    </div>
                    <Skeleton className="h-6 w-20 rounded-full" />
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
                  title="Your document library is empty."
                  description="Upload a PDF, DOCX, or TXT file to get started."
                  actionLabel="Upload Documents"
                  onAction={onOpenUpload}
                />
              </div>
            ) : (
              <div className="divide-y divide-hairline">
                {recentDocs.map((doc) => {
                  const normalized = normalizeDocStatus(doc.status);
                  const isMenuOpen = openMenuDocId === doc.id;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => onSelectDoc(doc.id)}
                      className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-raised/45 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <FileTypeBadge fileType={doc.file_type} />
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-[13.5px] font-medium text-ink truncate"
                            title={doc.display_name}
                          >
                            {doc.display_name}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-secondary tabular-nums mt-0.5">
                            <span>Uploaded {formatDate(doc.created_at)}</span>
                            <span>·</span>
                            <span>
                              {doc.page_count
                                ? `${doc.page_count} ${doc.page_count === 1 ? "page" : "pages"}`
                                : "Pending pages"}
                            </span>
                          </div>
                          {normalized === "Failed" && doc.error_message && (
                            <p className="text-[11px] text-[var(--danger)] truncate mt-0.5">
                              {doc.error_message}
                            </p>
                          )}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-2 shrink-0 relative"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <StatusBadge status={doc.status} />

                        <div className="relative" ref={isMenuOpen ? menuRef : undefined}>
                          <button
                            type="button"
                            onClick={() => setOpenMenuDocId(isMenuOpen ? null : doc.id)}
                            aria-label={`Actions for ${doc.display_name}`}
                            className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-raised transition-colors"
                          >
                            <MoreVertical className="w-4 h-4" strokeWidth={1.5} />
                          </button>

                          {isMenuOpen && (
                            <div className="absolute right-0 mt-1 w-44 bg-surface border border-hairline rounded-xl shadow-[var(--shadow-popover)] p-1.5 z-40 text-xs space-y-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuDocId(null);
                                  onSelectDoc(doc.id);
                                }}
                                className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-ink-secondary hover:text-ink hover:bg-raised transition-colors text-left"
                              >
                                <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                                <span>View document</span>
                              </button>

                              {normalized === "Ready" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuDocId(null);
                                    onOpenSummaries();
                                  }}
                                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-ink-secondary hover:text-ink hover:bg-raised transition-colors text-left"
                                >
                                  <AlignLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                                  <span>View summaries</span>
                                </button>
                              )}

                              {normalized === "Failed" && (
                                <button
                                  type="button"
                                  disabled={retryingId === doc.id}
                                  onClick={() => handleRetryDoc(doc)}
                                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-accent-ink hover:bg-accent-soft transition-colors text-left disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                                  <span>Retry processing</span>
                                </button>
                              )}

                              <div className="my-1 border-t border-hairline" />

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuDocId(null);
                                  onDeleteDoc(doc.id);
                                }}
                                className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors text-left font-medium"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: F. Ask Your Documents + G. Quick Actions */}
        <div className="space-y-6">
          {/* F. AI Assistant Quick Panel */}
          <Card className="p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Ask your documents</h2>
              <p className="text-xs text-ink-secondary">
                {hasReadyDocs
                  ? `Query ${statusCounts.ready} ready ${
                      statusCounts.ready === 1 ? "document" : "documents"
                    } with grounded citations`
                  : "Upload and index at least one document to ask questions."}
              </p>
            </div>

            <form onSubmit={handleAskSubmit} className="space-y-2.5">
              <textarea
                rows={3}
                disabled={!hasReadyDocs}
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleAskSubmit(e);
                  }
                }}
                placeholder={
                  hasReadyDocs
                    ? "Ask a question about your uploaded files..."
                    : "Index a document first to enable AI Q&A..."
                }
                className="w-full rounded-lg bg-canvas border border-hairline focus:border-accent-secondary px-3 py-2.5 text-[13px] text-ink placeholder-ink-muted outline-none resize-none transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
              />
              <Button
                type="submit"
                size="md"
                disabled={!hasReadyDocs || !askInput.trim()}
                className="w-full justify-center"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ask AI Assistant</span>
              </Button>
            </form>

            <div className="pt-3 border-t border-hairline space-y-1.5">
              <div className="text-[11px] font-medium text-ink-muted uppercase tracking-wider">
                Suggested prompts
              </div>
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!hasReadyDocs}
                  onClick={() => onNavigateTab("chat", prompt)}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-ink-secondary hover:text-ink hover:bg-raised border border-transparent hover:border-hairline transition-colors flex items-center justify-between gap-2 group disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-transparent"
                >
                  <span className="truncate">{prompt}</span>
                  <ArrowRight
                    className="w-3 h-3 text-ink-muted group-hover:text-accent-secondary shrink-0"
                    strokeWidth={1.5}
                  />
                </button>
              ))}
            </div>
          </Card>

          {/* G. Quick Actions */}
          <Card className="p-5 space-y-3.5">
            <h2 className="text-sm font-semibold text-ink">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {quickActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.onClick}
                    className="p-3.5 rounded-xl bg-canvas border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/60 transition-colors flex flex-col items-center justify-center text-center gap-2 group"
                  >
                    <span className="w-8 h-8 rounded-lg bg-surface border border-hairline text-ink group-hover:text-accent-secondary flex items-center justify-center shadow-[var(--shadow-card)] transition-colors">
                      <Icon className="w-4 h-4" strokeWidth={1.6} />
                    </span>
                    <span className="text-xs font-medium text-ink leading-snug">
                      {act.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </motion.div>
  );
};
