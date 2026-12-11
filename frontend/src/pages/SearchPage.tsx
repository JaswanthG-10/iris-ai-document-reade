import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Search,
  FileText,
  ArrowRight,
  BookOpen,
  MessageSquare,
  ExternalLink,
  Loader2,
  AlertCircle
} from "lucide-react";
import { chatApi } from "../services/api";
import type { Document, Message } from "../types";
import { useCollections } from "../context/CollectionsContext";
import {
  Button,
  Card,
  FileTypeBadge,
  StatusBadge,
  EmptyStateBlock
} from "../components/ui/DesignSystem";

interface SearchPageProps {
  documents: Document[];
  onSelectDoc: (docId: number) => void;
  onOpenChatWithQuery: (query: string, docIds?: number[]) => void;
}

export const SearchPage: React.FC<SearchPageProps> = ({
  documents,
  onSelectDoc,
  onOpenChatWithQuery
}) => {
  const { collections, docCollections } = useCollections();

  const [query, setQuery] = useState("");
  const [collectionFilter, setCollectionFilter] = useState<string>("All");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastQuery, setLastQuery] = useState<string>("");
  const [resultMessage, setResultMessage] = useState<Message | null>(null);
  const [searchConvId, setSearchConvId] = useState<number | null>(null);

  const readyDocs = useMemo(
    () => documents.filter((d) => d.status === "Ready"),
    [documents]
  );

  const scopedDocIds = useMemo(() => {
    if (collectionFilter === "All") return undefined;
    return readyDocs
      .filter((d) => docCollections[d.id] === collectionFilter)
      .map((d) => d.id);
  }, [collectionFilter, readyDocs, docCollections]);

  const matchingFileNames = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return documents
      .filter((d) => d.display_name.toLowerCase().includes(q))
      .slice(0, 5);
  }, [documents, query]);

  const handleSemanticSearch = async (e: React.FormEvent, overrideQuery?: string) => {
    e.preventDefault();
    const targetQuery = (overrideQuery ?? query).trim();
    if (!targetQuery || searching) return;

    if (readyDocs.length === 0) {
      setSearchError("Upload and index at least one document before running semantic search.");
      return;
    }

    if (collectionFilter !== "All" && (!scopedDocIds || scopedDocIds.length === 0)) {
      setSearchError("No ready documents are assigned to the selected collection.");
      return;
    }

    setSearching(true);
    setSearchError(null);
    setLastQuery(targetQuery);

    try {
      let convId = searchConvId;
      if (!convId) {
        const conv = await chatApi.createConversation("Semantic Search Session");
        convId = conv.id;
        setSearchConvId(convId);
      }

      const reply = await chatApi.submitQuestion(convId, targetQuery, scopedDocIds);
      setResultMessage(reply);
    } catch (err: any) {
      setSearchError(err?.message || "Semantic search failed. Please check backend connectivity.");
    } finally {
      setSearching(false);
    }
  };

  const exampleQueries = [
    "Key compliance obligations and security SLAs",
    "Project deliverables, milestones, and timelines",
    "Financial metrics, pricing, and revenue targets",
    "Technical architecture and system dependencies"
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-6xl mx-auto p-5 sm:p-8 space-y-6 font-sans text-ink"
    >
      {/* Header */}
      <div className="pb-5 border-b border-hairline space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
          Semantic Search
        </h1>
        <p className="text-[13px] text-ink-secondary">
          Search across indexed document passages by meaning, not just exact keywords, with page-level relevance scores.
        </p>
      </div>

      {/* Search Bar */}
      <Card className="p-4 sm:p-5 space-y-4">
        <form onSubmit={(e) => handleSemanticSearch(e)} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              strokeWidth={1.5}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search concepts, clauses, metrics, or questions across your corpus..."
              className="w-full h-10 bg-canvas border border-hairline focus:border-accent rounded-lg pl-10 pr-4 text-[13px] text-ink placeholder-ink-muted outline-none transition-colors"
            />
          </div>

          <select
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            aria-label="Filter search by collection"
            className="h-10 px-3 rounded-lg bg-canvas border border-hairline text-xs text-ink focus:outline-none focus:border-accent"
          >
            <option value="All">All collections ({readyDocs.length} ready)</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <Button type="submit" size="lg" disabled={searching || !query.trim()} isLoading={searching}>
            <span>Search</span>
          </Button>
        </form>

        {/* Quick File Name Matches */}
        {matchingFileNames.length > 0 && (
          <div className="pt-3 border-t border-hairline space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Matching document titles
            </div>
            <div className="flex flex-wrap gap-2">
              {matchingFileNames.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onSelectDoc(doc.id)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] text-xs text-ink transition-colors"
                >
                  <FileTypeBadge fileType={doc.file_type} />
                  <span className="truncate max-w-[200px]">{doc.display_name}</span>
                  <StatusBadge status={doc.status} />
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Error State */}
      {searchError && (
        <div className="p-4 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/25 flex items-center gap-3 text-xs text-[var(--danger)]">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{searchError}</span>
        </div>
      )}

      {/* Results Area */}
      {searching ? (
        <Card className="p-8 flex flex-col items-center justify-center text-center space-y-3">
          <Loader2 className="w-6 h-6 text-accent animate-spin" strokeWidth={1.75} />
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">Searching vector index</p>
            <p className="text-xs text-ink-muted">
              Computing cosine similarity across ChromaDB embeddings...
            </p>
          </div>
        </Card>
      ) : resultMessage ? (
        <div className="space-y-5">
          {/* Synthesized Overview */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-accent">
                  Search synthesis
                </div>
                <h2 className="text-sm font-semibold text-ink mt-0.5">
                  Results for "{lastQuery}"
                </h2>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenChatWithQuery(lastQuery, scopedDocIds)}
              >
                <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Continue in AI Assistant</span>
              </Button>
            </div>

            <div className="text-[13px] text-ink leading-relaxed whitespace-pre-wrap">
              {resultMessage.content}
            </div>
          </Card>

          {/* Ranked Source Passages */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-accent" strokeWidth={1.75} />
                <span>
                  Matched Passages ({resultMessage.sources?.length || 0})
                </span>
              </h3>
            </div>

            {!resultMessage.sources || resultMessage.sources.length === 0 ? (
              <EmptyStateBlock
                icon={Search}
                title="No relevant passages found"
                description="Try broadening your search terms or clearing the collection filter."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {resultMessage.sources.map((src, idx) => {
                  const docObj = documents.find((d) => d.id === src.document_id);
                  const score = Math.round((src.relevance_score ?? 0.85) * 100);
                  return (
                    <Card key={src.id || idx} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent font-mono text-[11px] font-medium border border-accent/20">
                            #{idx + 1}
                          </span>
                          <FileText className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
                          <span className="text-[13px] font-semibold text-ink truncate">
                            {docObj?.display_name || `Document #${src.document_id}`}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2 py-0.5 rounded bg-canvas border border-hairline font-mono text-[11px] text-ink-secondary tabular-nums">
                            Page {src.page_number ?? 1}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--positive-soft)] border border-[var(--positive)]/20 font-mono text-[11px] text-[var(--positive)] tabular-nums">
                            {score}% match
                          </span>
                          {src.document_id && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onSelectDoc(src.document_id!)}
                            >
                              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                              <span>Open</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      <p className="text-[13px] text-ink-secondary leading-relaxed border-l-2 border-accent/35 pl-3">
                        "{src.supporting_excerpt}"
                      </p>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <Card className="p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-ink">Try a semantic query</h2>
            <p className="text-xs text-ink-muted">
              Select an example query below to test vector retrieval across your indexed documents
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {exampleQueries.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={(e) => {
                  setQuery(ex);
                  handleSemanticSearch(e, ex);
                }}
                className="p-3.5 rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/60 text-left flex items-center justify-between gap-3 transition-colors group"
              >
                <span className="text-xs font-medium text-ink">{ex}</span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-ink-muted group-hover:text-accent shrink-0"
                  strokeWidth={1.5}
                />
              </button>
            ))}
          </div>
        </Card>
      )}
    </motion.div>
  );
};
