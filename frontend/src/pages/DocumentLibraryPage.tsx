import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Search,
  Upload,
  Trash2,
  LayoutGrid,
  List,
  Eye,
  FolderOpen,
  FileSearch,
  Filter,
  RotateCcw
} from "lucide-react";
import { docApi } from "../services/api";
import {
  Button,
  Card,
  StatusBadge,
  FileTypeBadge,
  Skeleton,
  EmptyStateBlock,
  ErrorStateBlock,
  normalizeDocStatus,
  type NormalizedDocState
} from "../components/ui/DesignSystem";
import { useCollections } from "../context/CollectionsContext";
import { useToast } from "../context/ToastContext";
import type { Document } from "../types";

interface DocumentLibraryPageProps {
  documents: Document[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenUpload: () => void;
  onSelectDoc: (id: number) => void;
  onDeleteDoc: (id: number) => void;
}

export const DocumentLibraryPage: React.FC<DocumentLibraryPageProps> = ({
  documents,
  loading,
  error,
  onRetry,
  onOpenUpload,
  onSelectDoc,
  onDeleteDoc
}) => {
  const { collections, docCollections, getDocCollection, assignDocToCollection } = useCollections();
  const { toast } = useToast();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | NormalizedDocState>("All");
  const [typeFilter, setTypeFilter] = useState<string>("All");
  const [collectionFilter, setCollectionFilter] = useState<string>("All");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "name" | "size">("newest");
  const [retryingDocId, setRetryingDocId] = useState<number | null>(null);

  const handleRetryDoc = async (doc: Document) => {
    if (retryingDocId !== null) return;
    setRetryingDocId(doc.id);
    try {
      const updated = await docApi.retry(doc.id);
      if (onRetry) onRetry();
      if (updated.status === "Ready") {
        toast({ variant: "success", title: "Document processed", description: doc.display_name });
      } else {
        toast({
          variant: "error",
          title: "Retry failed",
          description: updated.error_message || "Document processing failed."
        });
      }
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Retry failed",
        description: err?.message || "Could not reprocess document."
      });
    } finally {
      setRetryingDocId(null);
    }
  };

  const availableTypes = useMemo(() => {
    const set = new Set(documents.map((d) => (d.file_type || "").toUpperCase()).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [documents]);

  const filteredDocs = useMemo(() => {
    return documents
      .filter((doc) => {
        const matchesQuery = doc.display_name.toLowerCase().includes(searchQuery.trim().toLowerCase());
        const normalized = normalizeDocStatus(doc.status);
        const matchesStatus = statusFilter === "All" || normalized === statusFilter;
        const matchesType =
          typeFilter === "All" || (doc.file_type || "").toUpperCase() === typeFilter;
        const assignedColId = docCollections[doc.id];
        const matchesCollection =
          collectionFilter === "All" ||
          (collectionFilter === "Unassigned" && !assignedColId) ||
          assignedColId === collectionFilter;
        return matchesQuery && matchesStatus && matchesType && matchesCollection;
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.display_name.localeCompare(b.display_name);
        if (sortBy === "size") return (b.size_bytes || 0) - (a.size_bytes || 0);
        if (sortBy === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [documents, searchQuery, statusFilter, typeFilter, collectionFilter, sortBy, docCollections]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "All" ||
    typeFilter !== "All" ||
    collectionFilter !== "All";

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setTypeFilter("All");
    setCollectionFilter("All");
  };

  const handleCollectionChange = (docId: number, colId: string, docName: string) => {
    assignDocToCollection(docId, colId || null);
    const colName = collections.find((c) => c.id === colId)?.name;
    toast({
      variant: "info",
      title: colId ? `Assigned to ${colName}` : "Removed from collection",
      description: docName
    });
  };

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

  const formatSize = (bytes: number) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6 max-w-7xl mx-auto p-5 sm:p-8 font-sans text-ink"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            My Documents
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Manage uploaded files, monitor indexing status, assign collections, and inspect extracted pages.
          </p>
        </div>

        <Button onClick={onOpenUpload} size="lg" className="shrink-0 self-start sm:self-auto">
          <Upload className="w-4 h-4" strokeWidth={1.75} />
          <span>Upload Documents</span>
        </Button>
      </div>

      {/* Search & Filter Toolbar */}
      <Card className="p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              strokeWidth={1.5}
            />
            <input
              type="text"
              placeholder="Search documents by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 bg-canvas border border-hairline focus:border-accent text-[13px] rounded-lg pl-9 pr-3 text-ink placeholder-ink-muted focus:outline-none transition-colors"
            />
          </div>

          {/* Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-ink-muted mr-1">
              <Filter className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Filters:</span>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "All" | NormalizedDocState)}
              aria-label="Filter by status"
              className="h-9 px-2.5 rounded-lg bg-canvas border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
            >
              <option value="All">All statuses</option>
              <option value="Ready">Ready</option>
              <option value="Processing">Processing</option>
              <option value="Indexing">Indexing</option>
              <option value="Uploading">Uploading</option>
              <option value="Failed">Failed</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by file type"
              className="h-9 px-2.5 rounded-lg bg-canvas border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
            >
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {t === "All" ? "All types" : t}
                </option>
              ))}
            </select>

            <select
              value={collectionFilter}
              onChange={(e) => setCollectionFilter(e.target.value)}
              aria-label="Filter by collection"
              className="h-9 px-2.5 rounded-lg bg-canvas border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
            >
              <option value="All">All collections</option>
              <option value="Unassigned">Unassigned</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort documents"
              className="h-9 px-2.5 rounded-lg bg-canvas border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name (A–Z)</option>
              <option value="size">Largest size</option>
            </select>

            <div className="flex items-center bg-canvas border border-hairline rounded-lg p-0.5 ml-auto sm:ml-0">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="List view"
                className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors ${
                  viewMode === "list"
                    ? "bg-surface text-ink shadow-[var(--shadow-card)]"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <List className="w-4 h-4" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors ${
                  viewMode === "grid"
                    ? "bg-surface text-ink shadow-[var(--shadow-card)]"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </div>

        {/* Summary count bar */}
        <div className="flex items-center justify-between text-[11px] text-ink-muted pt-1 border-t border-hairline">
          <span className="tabular-nums">
            Showing {filteredDocs.length} of {documents.length}{" "}
            {documents.length === 1 ? "document" : "documents"}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-accent hover:underline font-medium"
            >
              Clear filters
            </button>
          )}
        </div>
      </Card>

      {/* Content Area */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Card key={i} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1">
                <Skeleton className="w-8 h-6" />
                <Skeleton className="h-4 w-56" />
              </div>
              <Skeleton className="h-5 w-24 hidden sm:block" />
              <Skeleton className="h-5 w-20" />
            </Card>
          ))}
        </div>
      ) : error ? (
        <ErrorStateBlock message={error} onRetry={onRetry} />
      ) : documents.length === 0 ? (
        <div className="py-6">
          <EmptyStateBlock
            icon={FolderOpen}
            title="No documents uploaded yet"
            description="Upload PDF, DOCX, or TXT files to build your searchable, citation-ready knowledge library."
            actionLabel="Upload Documents"
            onAction={onOpenUpload}
          />
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="py-6">
          <EmptyStateBlock
            icon={FileSearch}
            title="No documents match your filters"
            description="Try adjusting your search query, status filter, or collection selection."
            actionLabel="Clear filters"
            onAction={clearFilters}
            secondaryLabel="Upload new"
            onSecondaryAction={onOpenUpload}
          />
        </div>
      ) : viewMode === "list" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-hairline bg-canvas/70 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  <th className="py-3 px-5">Document</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 hidden md:table-cell">Collection</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">Pages</th>
                  <th className="py-3 px-3 text-right hidden lg:table-cell">Size</th>
                  <th className="py-3 px-3 hidden sm:table-cell">Uploaded</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
                {filteredDocs.map((doc) => {
                  const assignedColId = docCollections[doc.id] || "";
                  return (
                    <tr
                      key={doc.id}
                      onClick={() => onSelectDoc(doc.id)}
                      className="hover:bg-raised/40 cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileTypeBadge fileType={doc.file_type} />
                          <div className="min-w-0">
                            <p
                              className="font-medium text-ink truncate max-w-[200px] sm:max-w-[280px]"
                              title={doc.display_name}
                            >
                              {doc.display_name}
                            </p>
                            {doc.error_message && normalizeDocStatus(doc.status) === "Failed" && (
                              <p className="text-[11px] text-[var(--danger)] truncate max-w-[240px]">
                                {doc.error_message}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusBadge status={doc.status} />
                      </td>

                      <td
                        className="py-3.5 px-3 hidden md:table-cell"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={assignedColId}
                          aria-label={`Collection for ${doc.display_name}`}
                          onChange={(e) =>
                            handleCollectionChange(doc.id, e.target.value, doc.display_name)
                          }
                          className="h-7 px-2 rounded-md bg-canvas border border-hairline hover:border-[var(--border-strong)] text-xs text-ink-secondary focus:outline-none focus:border-accent max-w-[160px]"
                        >
                          <option value="">Unassigned</option>
                          {collections.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums hidden sm:table-cell">
                        {doc.page_count || "—"}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs text-ink-muted tabular-nums hidden lg:table-cell">
                        {formatSize(doc.size_bytes)}
                      </td>

                      <td className="py-3.5 px-3 text-xs text-ink-muted tabular-nums whitespace-nowrap hidden sm:table-cell">
                        {formatDate(doc.created_at)}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {normalizeDocStatus(doc.status) === "Failed" && (
                            <button
                              type="button"
                              disabled={retryingDocId === doc.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRetryDoc(doc);
                              }}
                              aria-label={`Retry ${doc.display_name}`}
                              title="Retry processing"
                              className="p-1.5 rounded-md text-accent hover:bg-accent-soft transition-colors disabled:opacity-40"
                            >
                              <RotateCcw
                                className={`w-4 h-4 ${retryingDocId === doc.id ? "animate-spin" : ""}`}
                                strokeWidth={1.5}
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectDoc(doc.id);
                            }}
                            aria-label={`Preview ${doc.display_name}`}
                            title="Preview document"
                            className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-raised transition-colors"
                          >
                            <Eye className="w-4 h-4" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteDoc(doc.id);
                            }}
                            aria-label={`Delete ${doc.display_name}`}
                            title="Delete document"
                            className="p-1.5 rounded-md text-ink-muted hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => {
            const col = getDocCollection(doc.id);
            const assignedColId = docCollections[doc.id] || "";
            return (
              <Card
                key={doc.id}
                interactive
                onClick={() => onSelectDoc(doc.id)}
                className="p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <FileTypeBadge fileType={doc.file_type} />
                    <StatusBadge status={doc.status} />
                  </div>

                  <div className="space-y-1 min-w-0">
                    <h3
                      className="text-sm font-semibold text-ink truncate"
                      title={doc.display_name}
                    >
                      {doc.display_name}
                    </h3>
                    <div className="text-xs text-ink-muted font-mono tabular-nums flex items-center gap-2">
                      <span>{formatSize(doc.size_bytes)}</span>
                      <span>·</span>
                      <span>{doc.page_count ? `${doc.page_count} pages` : "Indexed"}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-hairline">
                  <div
                    className="flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-[11px] text-ink-muted">Collection</span>
                    <select
                      value={assignedColId}
                      aria-label={`Collection for ${doc.display_name}`}
                      onChange={(e) =>
                        handleCollectionChange(doc.id, e.target.value, doc.display_name)
                      }
                      className="h-7 px-2 rounded-md bg-canvas border border-hairline text-[11px] text-ink-secondary focus:outline-none focus:border-accent max-w-[155px]"
                    >
                      <option value="">Unassigned</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span className="tabular-nums">
                      {col ? col.name : formatDate(doc.created_at)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDoc(doc.id);
                        }}
                        aria-label={`Preview ${doc.display_name}`}
                        className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-raised transition-colors"
                      >
                        <Eye className="w-4 h-4" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteDoc(doc.id);
                        }}
                        aria-label={`Delete ${doc.display_name}`}
                        className="p-1.5 rounded-md text-ink-muted hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </motion.div>
  );
};
