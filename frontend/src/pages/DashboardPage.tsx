import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Upload,
  ArrowRight,
  MessageSquare,
  Database,
  Layers,
  Send,
  FolderOpen,
  MoreHorizontal,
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
      className="max-w-[1260px] mx-auto px-5 sm:px-7 py-5 space-y-5 font-sans text-ink"
    >
      {/* C. Welcome Section */}
      <div className="relative overflow-hidden rounded-2xl bg-[linear-gradient(125deg,#F8F9FE_0%,#EFF1FC_58%,#E5E8FA_100%)] border border-[#E2E5F4] shadow-[0_2px_10px_rgba(39,38,95,0.03)] px-6 sm:px-8 py-6 sm:py-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="relative z-10 space-y-3.5 max-w-xl">
          <div className="space-y-1">
            <h1 className="text-[22px] sm:text-[25px] font-bold text-ink tracking-[-0.025em] leading-tight">
              {greeting}, {firstName}!
            </h1>
            <p className="text-[13.5px] text-ink-secondary leading-relaxed">
              Manage your documents, explore insights, and find the information you need.
            </p>
          </div>

          <div>
            <Button onClick={onOpenUpload} size="lg" className="h-10 px-4 rounded-xl text-[13.5px] font-semibold">
              <Upload className="w-4 h-4" strokeWidth={1.8} />
              <span>Upload Documents</span>
            </Button>
          </div>
        </div>

        {/* Clean multi-sheet document illustration matching workspace aesthetic */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none relative z-10 shrink-0 w-[240px] h-[116px] -my-2"
        >
          <svg viewBox="0 0 260 130" fill="none" className="w-full h-full">
            <path
              d="M15 112C75 96 140 62 248 92V130H15V112Z"
              fill="#D8DDF7"
              fillOpacity="0.45"
            />
            <g transform="rotate(-14 78 72)">
              <rect x="34" y="22" width="74" height="92" rx="8" fill="#E6E9FA" stroke="#D2D7F3" strokeWidth="1.2" />
              <rect x="46" y="38" width="38" height="5" rx="2.5" fill="#BFC6EE" />
              <rect x="46" y="50" width="48" height="4" rx="2" fill="#D1D6F5" />
              <rect x="46" y="59" width="40" height="4" rx="2" fill="#D1D6F5" />
            </g>
            <g transform="rotate(6 145 68)">
              <rect x="104" y="14" width="84" height="104" rx="10" fill="#FFFFFF" stroke="#DFE3F4" strokeWidth="1.3" />
              <rect x="118" y="32" width="32" height="6" rx="3" fill="#6C6BE8" fillOpacity="0.28" />
              <rect x="118" y="46" width="54" height="4.5" rx="2.25" fill="#D9DDF5" />
              <rect x="118" y="56" width="48" height="4.5" rx="2.25" fill="#E5E8FA" />
              <rect x="118" y="66" width="52" height="4.5" rx="2.25" fill="#E5E8FA" />
              <rect x="118" y="76" width="36" height="4.5" rx="2.25" fill="#E5E8FA" />
            </g>
            <g transform="rotate(19 195 75)">
              <rect x="166" y="32" width="68" height="84" rx="8" fill="#EFF1FD" stroke="#D6DBF6" strokeWidth="1.2" />
              <rect x="178" y="48" width="34" height="4" rx="2" fill="#C4CAF2" />
              <rect x="178" y="58" width="42" height="3.5" rx="1.75" fill="#D6DBF6" />
            </g>
          </svg>
        </div>
      </div>

      {/* D. Four Horizontal Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="px-4 py-4 flex items-center gap-3.5 shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
          <div className="w-11 h-11 rounded-full bg-[#F1F2FB] border border-[#E5E8F5] text-accent-secondary flex items-center justify-center shrink-0">
            <FileText className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-ink-secondary truncate">Total Documents</div>
            {loadingDocs ? (
              <Skeleton className="h-7 w-14 mt-1" />
            ) : (
              <div className="text-[22px] font-bold text-ink tracking-[-0.02em] tabular-nums leading-tight mt-0.5">
                {documents.length}
              </div>
            )}
            <div className="text-[11px] font-medium text-ink-muted tabular-nums mt-0.5 truncate">
              {statusCounts.ready} ready · {statusCounts.failed} failed
            </div>
          </div>
        </Card>

        <Card className="px-4 py-4 flex items-center gap-3.5 shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
          <div className="w-11 h-11 rounded-full bg-[#F1F2FB] border border-[#E5E8F5] text-accent-secondary flex items-center justify-center shrink-0">
            <Layers className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-ink-secondary truncate">Indexed Pages</div>
            {loadingDocs ? (
              <Skeleton className="h-7 w-16 mt-1" />
            ) : (
              <div className="text-[22px] font-bold text-ink tracking-[-0.02em] tabular-nums leading-tight mt-0.5">
                {totalPages.toLocaleString()}
              </div>
            )}
            <div className="text-[11px] font-medium text-ink-muted mt-0.5 truncate">
              Across {documents.length} {documents.length === 1 ? "file" : "files"}
            </div>
          </div>
        </Card>

        <Card className="px-4 py-4 flex items-center gap-3.5 shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
          <div className="w-11 h-11 rounded-full bg-[#F1F2FB] border border-[#E5E8F5] text-accent-secondary flex items-center justify-center shrink-0">
            <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-ink-secondary truncate">AI Conversations</div>
            {loadingConvs ? (
              <Skeleton className="h-7 w-12 mt-1" />
            ) : (
              <div className="text-[22px] font-bold text-ink tracking-[-0.02em] tabular-nums leading-tight mt-0.5">
                {conversations.length}
              </div>
            )}
            <div className="text-[11px] font-medium text-ink-muted mt-0.5 truncate">
              Grounded Q&A threads
            </div>
          </div>
        </Card>

        <Card className="px-4 py-4 flex items-center gap-3.5 shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
          <div className="w-11 h-11 rounded-full bg-[#F1F2FB] border border-[#E5E8F5] text-accent-secondary flex items-center justify-center shrink-0">
            <Database className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-ink-secondary truncate">Storage Used</div>
            {loadingDocs ? (
              <Skeleton className="h-7 w-18 mt-1" />
            ) : (
              <div className="text-[22px] font-bold text-ink tracking-[-0.02em] tabular-nums leading-tight mt-0.5">
                {storageDisplay}
              </div>
            )}
            <div className="flex items-center gap-2 mt-1.5">
              <div className="flex-1 h-1.5 bg-[#EEF0FA] rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent-secondary rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(totalBytes > 0 ? 4 : 0, storageQuotaPercent)}%` }}
                />
              </div>
              <span className="text-[10.5px] font-medium text-ink-muted tabular-nums shrink-0">
                {storageQuotaPercent}% of 500 MB
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Main Content Grid: Recent Documents (8 cols) + AI Quick Panel & Quick Actions (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* E. Recent Documents */}
        <div className="lg:col-span-8">
          <Card className="overflow-visible shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Recent Documents</h2>
                <p className="text-[12px] text-ink-secondary mt-0.5">
                  Your uploaded files and their processing status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab("library")}
                className="text-[12.5px] font-semibold text-accent-secondary hover:text-accent hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {loadingDocs ? (
              <div className="px-5 pb-5 space-y-3 border-t border-hairline pt-4">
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
              <div className="p-6 border-t border-hairline">
                <ErrorStateBlock message={docsError} onRetry={onRetryDocs} />
              </div>
            ) : recentDocs.length === 0 ? (
              <div className="px-6 py-12 border-t border-hairline min-h-[340px] flex items-center justify-center">
                <EmptyStateBlock
                  plain
                  icon={FolderOpen}
                  title="Your document library is empty."
                  description="Upload a PDF, DOCX, or TXT file to get started."
                  actionLabel="Upload Documents"
                  onAction={onOpenUpload}
                />
              </div>
            ) : (
              <div>
                {/* Table-like Column Header */}
                <div className="hidden sm:grid sm:grid-cols-12 items-center px-5 py-2.5 bg-[#F8F9FD] border-y border-[#EBEEF6] text-[11px] font-semibold text-ink-secondary">
                  <div className="col-span-5">File Name</div>
                  <div className="col-span-3">Uploaded On</div>
                  <div className="col-span-1 text-center">Pages</div>
                  <div className="col-span-2 pl-2">Status</div>
                  <div className="col-span-1 text-right">Actions</div>
                </div>

                <div className="divide-y divide-[#F0F2F8]">
                  {recentDocs.map((doc) => {
                    const normalized = normalizeDocStatus(doc.status);
                    const isMenuOpen = openMenuDocId === doc.id;
                    return (
                      <div
                        key={doc.id}
                        onClick={() => onSelectDoc(doc.id)}
                        className="px-5 py-3 flex sm:grid sm:grid-cols-12 items-center justify-between gap-3 hover:bg-[#F9FAFE] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1 sm:col-span-5">
                          <FileTypeBadge fileType={doc.file_type} />
                          <div className="min-w-0 flex-1">
                            <p
                              className="text-[13px] font-medium text-ink truncate"
                              title={doc.display_name}
                            >
                              {doc.display_name}
                            </p>
                            <p className="text-[11px] text-ink-secondary sm:hidden mt-0.5 tabular-nums">
                              {formatDate(doc.created_at)} ·{" "}
                              {doc.page_count ? `${doc.page_count}p` : "—"}
                            </p>
                            {normalized === "Failed" && doc.error_message && (
                              <p className="text-[11px] text-[var(--danger)] truncate mt-0.5">
                                {doc.error_message}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="hidden sm:block sm:col-span-3 text-[12px] text-ink-secondary tabular-nums truncate">
                          {formatDate(doc.created_at)}
                        </div>

                        <div className="hidden sm:block sm:col-span-1 text-center text-[12px] text-ink-secondary tabular-nums">
                          {doc.page_count ? doc.page_count : "—"}
                        </div>

                        <div
                          className="shrink-0 sm:col-span-2 sm:pl-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <StatusBadge status={doc.status} />
                        </div>

                        <div
                          className="shrink-0 sm:col-span-1 flex justify-end relative"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative" ref={isMenuOpen ? menuRef : undefined}>
                            <button
                              type="button"
                              onClick={() => setOpenMenuDocId(isMenuOpen ? null : doc.id)}
                              aria-label={`Actions for ${doc.display_name}`}
                              className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                            >
                              <MoreHorizontal className="w-4 h-4" strokeWidth={1.6} />
                            </button>

                            {isMenuOpen && (
                              <div className="absolute right-0 mt-1 w-44 bg-surface border border-hairline rounded-xl shadow-[var(--shadow-popover)] p-1.5 z-40 text-xs space-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuDocId(null);
                                    onSelectDoc(doc.id);
                                  }}
                                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-ink-secondary hover:text-ink hover:bg-raised transition-colors text-left cursor-pointer"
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
                                    className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-ink-secondary hover:text-ink hover:bg-raised transition-colors text-left cursor-pointer"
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
                                    className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-accent-ink hover:bg-accent-soft transition-colors text-left disabled:opacity-50 cursor-pointer"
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
                                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors text-left font-medium cursor-pointer"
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
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: F. Ask Your Documents + G. Quick Actions */}
        <div className="lg:col-span-4 space-y-5">
          {/* F. AI Assistant Quick Panel */}
          <Card className="p-5 space-y-3.5 shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
            <div className="space-y-1">
              <h2 className="text-[15px] font-semibold text-ink">Ask your documents</h2>
              <p className="text-[12px] text-ink-secondary leading-snug">
                {hasReadyDocs
                  ? `Query ${statusCounts.ready} ready ${
                      statusCounts.ready === 1 ? "document" : "documents"
                    } with grounded citations.`
                  : "Upload and index at least one document to ask questions."}
              </p>
            </div>

            <form onSubmit={handleAskSubmit} className="flex items-center gap-2">
              <input
                type="text"
                disabled={!hasReadyDocs}
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder={
                  hasReadyDocs
                    ? "Ask a question about your documents..."
                    : "Index a document first to ask questions..."
                }
                aria-label="Ask your documents"
                className="flex-1 min-w-0 h-10 rounded-xl bg-[#F7F8FC] border border-[#E2E5F2] focus:bg-surface focus:border-accent-secondary px-3 text-[12.5px] text-ink placeholder-[#8A90A4] outline-none transition-colors disabled:bg-[#F3F5FB] disabled:border-[#E2E5F2] disabled:text-[#7E8498] disabled:cursor-not-allowed"
              />
              <Button
                type="submit"
                size="md"
                disabled={!hasReadyDocs || !askInput.trim()}
                aria-label="Ask AI Assistant"
                className="w-10 h-10 p-0 rounded-xl shrink-0 disabled:bg-[#D7DAE9] disabled:text-[#666B82] disabled:opacity-100"
              >
                <Send className="w-4 h-4" strokeWidth={1.75} />
              </Button>
            </form>

            <div className="pt-1 space-y-2">
              <div className="text-[11.5px] font-semibold text-ink">
                Suggested prompts:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={!hasReadyDocs}
                    onClick={() => onNavigateTab("chat", prompt)}
                    className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-[#F1F3FC] hover:bg-[#E6E9FA] text-[#3B3F5E] border border-[#E3E6F4] transition-colors text-left cursor-pointer disabled:bg-[#F5F6FB] disabled:text-[#8E93A6] disabled:border-[#E7E9F4] disabled:cursor-not-allowed"
                  >
                    {prompt.replace(/\.$/, "")}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* G. Quick Actions */}
          <Card className="p-5 space-y-3 shadow-[0_1px_3px_rgba(23,26,50,0.03)]">
            <h2 className="text-[15px] font-semibold text-ink">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {quickActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.onClick}
                    className="p-3 rounded-xl bg-[#F8F9FD] border border-[#E7E9F4] hover:border-[#CFD4EB] hover:bg-[#F1F3FC] transition-colors flex flex-col items-center justify-center text-center gap-2 group cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-lg bg-surface border border-[#E5E8F4] text-accent group-hover:text-accent-secondary flex items-center justify-center shadow-[0_1px_2px_rgba(23,26,50,0.04)] transition-colors">
                      <Icon className="w-4 h-4" strokeWidth={1.7} />
                    </span>
                    <span className="text-[11.5px] font-medium text-ink leading-tight">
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
