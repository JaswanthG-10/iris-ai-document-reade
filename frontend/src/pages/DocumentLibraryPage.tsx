import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Search,
  Upload,
  Trash2,
  LayoutGrid,
  List,
  Star,
  BookOpen
} from "lucide-react";
import { Button, Badge, Skeleton } from "../components/ui/DesignSystem";
import type { Document } from "../types";

interface DocumentLibraryPageProps {
  documents: Document[];
  loading: boolean;
  onOpenUpload: () => void;
  onSelectDoc: (id: number) => void;
  onDeleteDoc: (id: number) => void;
}

export const DocumentLibraryPage: React.FC<DocumentLibraryPageProps> = ({
  documents,
  loading,
  onOpenUpload,
  onSelectDoc,
  onDeleteDoc
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState<"name" | "date" | "size">("date");
  const [favorites, setFavorites] = useState<number[]>([]);

  const toggleFavorite = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredDocs = documents
    .filter((doc) =>
      doc.display_name.toLowerCase().includes(searchQuery.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === "name") return a.display_name.localeCompare(b.display_name);
      if (sortBy === "size") return (b.size_bytes || 0) - (a.size_bytes || 0);
      return b.id - a.id;
    });

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6 max-w-7xl mx-auto p-6 font-sans text-ink"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
            Document library
          </h1>
          <p className="text-sm text-ink-secondary">
            Browse uploaded files, inspect extracted text, and manage your indexed corpus
          </p>
        </div>

        <Button onClick={onOpenUpload} size="md" className="shrink-0 self-start sm:self-auto">
          <Upload className="w-4 h-4" strokeWidth={1.5} />
          <span>Upload document</span>
        </Button>
      </div>

      {/* Filter & View Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            type="text"
            placeholder="Search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 bg-surface border border-hairline focus:border-accent text-sm rounded-lg pl-9 pr-3 text-ink placeholder-ink-muted focus:outline-none transition-colors"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "name" | "date" | "size")}
            aria-label="Sort documents"
            className="h-9 px-3 rounded-lg bg-surface border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
          >
            <option value="date">Newest first</option>
            <option value="name">Name (A–Z)</option>
            <option value="size">Largest file</option>
          </select>

          <div className="flex items-center bg-surface border border-hairline rounded-lg p-0.5">
            <button
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors ${
                viewMode === "grid" ? "bg-raised text-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
            </button>
            <button
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors ${
                viewMode === "list" ? "bg-raised text-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              <List className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Document Grid / List */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-surface border border-hairline p-5 space-y-3">
              <Skeleton className="w-8 h-8" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="p-12 rounded-xl bg-surface border border-hairline text-center space-y-4 max-w-md mx-auto my-8">
          <div className="w-10 h-10 rounded-lg bg-raised border border-hairline text-ink-muted flex items-center justify-center mx-auto">
            <BookOpen className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-medium text-ink">No matching documents</h3>
            <p className="text-xs text-ink-muted">
              Adjust your search filter or upload a new file to the workspace
            </p>
          </div>
          <Button size="sm" onClick={onOpenUpload}>
            Upload document
          </Button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => {
            const isFav = favorites.includes(doc.id);
            return (
              <div
                key={doc.id}
                onClick={() => onSelectDoc(doc.id)}
                className="p-5 rounded-xl bg-surface border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/30 shadow-[var(--shadow-card)] cursor-pointer flex flex-col justify-between gap-4 transition-[background-color,border-color] duration-150 ease-editorial"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-raised border border-hairline text-ink-secondary flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-ink truncate" title={doc.display_name}>
                        {doc.display_name}
                      </h3>
                      <p className="text-xs text-ink-muted font-mono tabular-nums">
                        {doc.file_type.toUpperCase()} · {(doc.size_bytes / 1024).toFixed(0)} KB
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={(e) => toggleFavorite(doc.id, e)}
                    aria-label={isFav ? "Remove bookmark" : "Bookmark document"}
                    className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                      isFav ? "text-[var(--warning)]" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    <Star className="w-4 h-4" strokeWidth={1.5} fill={isFav ? "currentColor" : "none"} />
                  </button>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-hairline">
                  <Badge variant={doc.status === "Ready" ? "emerald" : doc.status === "Failed" ? "rose" : "amber"}>
                    {doc.status}
                  </Badge>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDoc(doc.id);
                    }}
                    aria-label="Delete document"
                    className="p-1.5 text-ink-muted hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-lg transition-colors"
                    title="Delete document"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-surface border border-hairline rounded-xl overflow-hidden divide-y divide-hairline">
          {filteredDocs.map((doc) => {
            const isFav = favorites.includes(doc.id);
            return (
              <div
                key={doc.id}
                onClick={() => onSelectDoc(doc.id)}
                className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-raised/40 cursor-pointer transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-lg bg-raised border border-hairline text-ink-secondary flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-ink truncate">{doc.display_name}</div>
                    <div className="text-xs text-ink-muted font-mono tabular-nums">
                      {doc.file_type.toUpperCase()} · {(doc.size_bytes / 1024).toFixed(0)} KB · {doc.page_count || 1} pages
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <Badge variant={doc.status === "Ready" ? "emerald" : doc.status === "Failed" ? "rose" : "amber"}>
                    {doc.status}
                  </Badge>
                  <button
                    onClick={(e) => toggleFavorite(doc.id, e)}
                    aria-label={isFav ? "Remove bookmark" : "Bookmark document"}
                    className={`p-1.5 rounded-lg transition-colors ${
                      isFav ? "text-[var(--warning)]" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    <Star className="w-4 h-4" strokeWidth={1.5} fill={isFav ? "currentColor" : "none"} />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDoc(doc.id);
                    }}
                    aria-label="Delete document"
                    className="p-1.5 text-ink-muted hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
};
