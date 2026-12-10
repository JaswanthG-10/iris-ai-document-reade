import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { docApi, chatApi } from "../services/api";
import type { Document, Conversation } from "../types";
import { UploadModal } from "../components/documents/UploadModal";
import { Button, Badge } from "../components/ui/DesignSystem";
import {
  FileText,
  Upload,
  ArrowRight,
  ListChecks,
  BookOpen,
  HelpCircle,
  FileSearch
} from "lucide-react";

interface DashboardPageProps {
  onSelectDoc?: (id: number) => void;
  onNavigateToLibrary?: () => void;
  onNavigateTab?: (tab: string, query?: string) => void;
  onUploadSuccess?: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onSelectDoc,
  onNavigateToLibrary,
  onNavigateTab,
  onUploadSuccess
}) => {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);

  const fetchDashboardData = async () => {
    try {
      const [docsData, convsData] = await Promise.all([
        docApi.list(),
        chatApi.listConversations()
      ]);
      setDocuments(docsData);
      setConversations(convsData);
    } catch (err) {
      console.error("Failed loading dashboard data:", err);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const readyDocs = documents.filter((d) => d.status === "Ready");
  const recentDocs = documents.slice(0, 6);
  const totalMb = (documents.reduce((acc, d) => acc + (d.size_bytes || 0), 0) / (1024 * 1024)).toFixed(1);

  const quickTools = [
    {
      label: "Executive summary",
      meta: "Overview and key findings",
      query: "Summarize this document and present an executive summary.",
      icon: FileSearch
    },
    {
      label: "Action items",
      meta: "Tasks, deliverables, and owners",
      query: "Extract all key action items, tasks, and responsibilities.",
      icon: ListChecks
    },
    {
      label: "Study flashcards",
      meta: "Concept review Q&A deck",
      query: "Generate interactive study flashcards from the text.",
      icon: BookOpen
    },
    {
      label: "Comprehension quiz",
      meta: "5 questions with answer keys",
      query: "Create a 5-question comprehension quiz with answer keys.",
      icon: HelpCircle
    }
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-8 max-w-7xl mx-auto p-6 font-sans text-ink"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
            Overview
          </h1>
          <p className="text-sm text-ink-secondary">
            Manage indexed documents, inspect passage status, and run citation-backed analyses
          </p>
        </div>

        <Button onClick={() => setUploadOpen(true)} size="md" className="shrink-0 self-start sm:self-auto">
          <Upload className="w-4 h-4" strokeWidth={1.5} />
          <span>Upload document</span>
        </Button>
      </div>

      {/* Compact Stat Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Indexed documents", val: documents.length, meta: "Total uploaded files" },
          { label: "Ready for queries", val: readyDocs.length, meta: `${documents.length - readyDocs.length} processing or failed` },
          { label: "Chat threads", val: conversations.length, meta: "Saved Q&A sessions" },
          { label: "Corpus storage", val: `${totalMb} MB`, meta: "Vector & file footprint" }
        ].map((stat, idx) => (
          <div
            key={idx}
            className="p-5 rounded-xl bg-surface border border-hairline shadow-[var(--shadow-card)] flex flex-col justify-between gap-3"
          >
            <span className="text-xs font-medium text-ink-secondary">{stat.label}</span>
            <p className="text-3xl font-medium text-ink tracking-tight tabular-nums leading-none">
              {stat.val}
            </p>
            <span className="text-xs text-ink-muted tabular-nums">{stat.meta}</span>
          </div>
        ))}
      </div>

      {/* Main Asymmetric Split: Recent Documents (2 cols) + Quick Analyses (1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Documents */}
        <section className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-ink">Recent documents</h2>
            {onNavigateToLibrary && (
              <button
                onClick={onNavigateToLibrary}
                className="text-xs font-medium text-accent-ink hover:underline flex items-center gap-1"
              >
                <span>View library</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>

          {recentDocs.length === 0 ? (
            <div className="p-10 rounded-xl bg-surface border border-hairline text-center space-y-3">
              <div className="w-10 h-10 rounded-lg bg-raised border border-hairline flex items-center justify-center mx-auto text-ink-muted">
                <FileText className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">No documents uploaded yet</p>
                <p className="text-xs text-ink-muted">
                  Upload a PDF, DOCX, or TXT file to begin querying with citations
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setUploadOpen(true)}>
                Upload first document
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {recentDocs.map((doc) => (
                <div
                  key={doc.id}
                  onClick={() => onSelectDoc && onSelectDoc(doc.id)}
                  className="p-4 rounded-xl bg-surface border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/40 shadow-[var(--shadow-card)] cursor-pointer space-y-3 transition-[background-color,border-color] duration-150 ease-editorial"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-8 h-8 rounded-lg bg-raised border border-hairline text-ink-secondary flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <Badge variant={doc.status === "Ready" ? "emerald" : doc.status === "Failed" ? "rose" : "amber"}>
                      {doc.status}
                    </Badge>
                  </div>

                  <div className="space-y-0.5 min-w-0">
                    <h3 className="text-sm font-medium text-ink truncate" title={doc.display_name}>
                      {doc.display_name}
                    </h3>
                    <p className="text-xs text-ink-muted font-mono tabular-nums">
                      {doc.file_type.toUpperCase()} · {(doc.size_bytes / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quick Analyses */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-ink">Quick analyses</h2>
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab("prompts")}
                className="text-xs font-medium text-ink-secondary hover:text-ink"
              >
                All views
              </button>
            )}
          </div>

          <div className="p-2 rounded-xl bg-surface border border-hairline shadow-[var(--shadow-card)] space-y-1">
            {quickTools.map((tool, idx) => {
              const Icon = tool.icon;
              return (
                <button
                  key={idx}
                  onClick={() => onNavigateTab && onNavigateTab("chat", tool.query)}
                  className="w-full p-3 rounded-lg hover:bg-raised text-left flex items-center justify-between gap-3 transition-colors duration-150 ease-editorial group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-raised border border-hairline flex items-center justify-center text-ink-muted group-hover:text-ink shrink-0">
                      <Icon className="w-4 h-4" strokeWidth={1.5} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink truncate">{tool.label}</div>
                      <div className="text-xs text-ink-muted truncate">{tool.meta}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-ink shrink-0" strokeWidth={1.5} />
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {uploadOpen && (
        <UploadModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploadSuccess={() => {
            fetchDashboardData();
            if (onUploadSuccess) onUploadSuccess();
            setUploadOpen(false);
          }}
        />
      )}
    </motion.div>
  );
};
