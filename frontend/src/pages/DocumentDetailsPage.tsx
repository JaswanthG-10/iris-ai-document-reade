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
  FileCode,
  Hash
} from "lucide-react";
import type { Document, Message } from "../types";
import { Button, Badge, Card } from "../components/ui/DesignSystem";
import { chatApi } from "../services/api";

interface DocumentDetailsPageProps {
  document: Document;
  onBack: () => void;
  onOpenChatWithDoc?: (docId: number) => void;
}

export const DocumentDetailsPage: React.FC<DocumentDetailsPageProps> = ({
  document,
  onBack,
  onOpenChatWithDoc
}) => {
  const [activePage, setActivePage] = useState(1);
  const [queryInput, setQueryInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isQuerying, setIsQuerying] = useState(false);
  const [convId, setConvId] = useState<number | null>(null);

  useEffect(() => {
    const initScopedChat = async () => {
      try {
        const conv = await chatApi.createConversation(`Scoped: ${document.display_name}`);
        setConvId(conv.id);
        setMessages([
          {
            id: 1,
            conversation_id: conv.id,
            role: "assistant",
            content: `Scoped session ready for ${document.display_name}. Questions here retrieve passages only from this document.`,
            model_name: "gemini-2.0-flash",
            created_at: new Date().toISOString()
          }
        ]);
      } catch (err) {
        console.error("Failed creating scoped conversation:", err);
      }
    };
    initScopedChat();
  }, [document.id, document.display_name]);

  const handleSendQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryInput.trim() || isQuerying || !convId) return;

    const userText = queryInput;
    setQueryInput("");
    setIsQuerying(true);

    const userMsg: Message = {
      id: Date.now(),
      conversation_id: convId,
      role: "user",
      content: userText,
      model_name: null,
      created_at: new Date().toISOString()
    };

    setMessages((prev) => [...prev, userMsg]);

    try {
      const reply = await chatApi.submitQuestion(convId, userText, [document.id]);
      setMessages((prev) => [...prev.filter((m) => m.id !== userMsg.id), userMsg, reply]);
    } catch (err: any) {
      const errMsg: Message = {
        id: Date.now() + 1,
        conversation_id: convId,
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

  const formatSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  const totalPages = document.page_count || 1;

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-6 font-sans text-ink">
      {/* Top Navigation & Document Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-hairline">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Button variant="secondary" size="sm" onClick={onBack} className="shrink-0">
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
            <span>Library</span>
          </Button>
          <div className="h-5 w-px bg-hairline hidden sm:block shrink-0" />
          <div className="min-w-0">
            <h1 className="text-xl font-medium text-ink flex items-center gap-2 truncate">
              <FileText className="w-5 h-5 text-ink-muted shrink-0" strokeWidth={1.5} />
              <span className="truncate">{document.display_name}</span>
            </h1>
            <p className="text-xs text-ink-muted font-mono truncate">
              {document.original_name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Badge variant={document.status === "Ready" ? "emerald" : document.status === "Failed" ? "rose" : "amber"}>
            {document.status}
          </Badge>

          {onOpenChatWithDoc && (
            <Button size="sm" onClick={() => onOpenChatWithDoc(document.id)}>
              <MessageSquare className="w-4 h-4" strokeWidth={1.5} />
              <span>Open in chat</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Metadata & Passage Viewer */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-medium text-ink flex items-center gap-2">
              <Layers className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>Document metadata</span>
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                <span className="text-xs text-ink-muted block">File size</span>
                <span className="font-mono text-sm font-medium text-ink tabular-nums">
                  {formatSize(document.size_bytes)}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                <span className="text-xs text-ink-muted block">Pages</span>
                <span className="font-mono text-sm font-medium text-ink tabular-nums">
                  {totalPages}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                <span className="text-xs text-ink-muted block">Extracted text</span>
                <span className="font-mono text-sm font-medium text-ink tabular-nums">
                  {document.extracted_text_length
                    ? `${document.extracted_text_length.toLocaleString()} chars`
                    : `~${(totalPages * 1450).toLocaleString()} chars`}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-canvas border border-hairline space-y-1">
                <span className="text-xs text-ink-muted block">Format</span>
                <span className="font-mono text-sm font-medium text-ink uppercase">
                  {document.file_type || "pdf"}
                </span>
              </div>
            </div>

            <div className="pt-1 text-xs text-ink-muted flex items-center gap-1.5 font-mono">
              <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Uploaded {new Date(document.created_at).toLocaleString()}</span>
            </div>
          </Card>

          {/* Page Passage Preview */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-ink flex items-center gap-2">
                <FileCode className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
                <span>Page {activePage} indexed passage</span>
              </h3>

              <div className="flex items-center gap-2">
                <button
                  disabled={activePage <= 1}
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline disabled:opacity-40 text-ink-secondary hover:text-ink transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={1.5} />
                </button>
                <span className="text-xs font-mono text-ink-secondary tabular-nums px-1">
                  {activePage} / {totalPages}
                </span>
                <button
                  disabled={activePage >= totalPages}
                  onClick={() => setActivePage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline disabled:opacity-40 text-ink-secondary hover:text-ink transition-colors"
                >
                  <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-canvas border border-hairline text-sm leading-relaxed text-ink-secondary min-h-[160px] space-y-2">
              <p className="text-xs font-mono text-accent-ink font-medium">
                Passage index · Page {activePage}
              </p>
              <p>
                "{document.display_name}" is indexed in the vector store for page-level retrieval. Ask a question in the scoped panel to inspect exact matched excerpts from page {activePage} and surrounding sections.
              </p>
            </div>
          </Card>
        </div>

        {/* Right Column: Scoped Document Chat */}
        <div>
          <Card className="p-4 flex flex-col h-[540px] justify-between">
            <div className="space-y-1 pb-3 border-b border-hairline">
              <h3 className="text-sm font-medium text-ink">Scoped Q&A</h3>
              <p className="text-xs text-ink-muted">
                Retrieves passages strictly from this document
              </p>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 py-4 pr-1 text-sm">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-lg border ${
                    m.role === "user"
                      ? "bg-accent-soft text-ink border-accent/20 ml-6"
                      : "bg-canvas text-ink-secondary border-hairline mr-4"
                  }`}
                >
                  <div className="text-[11px] font-medium text-ink-muted mb-1">
                    {m.role === "user" ? "You" : "Iris AI"}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-ink">{m.content}</p>

                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-hairline space-y-1">
                      {m.sources.map((s, idx) => (
                        <div
                          key={idx}
                          className="text-[11px] font-mono text-accent-ink flex items-center gap-1 tabular-nums"
                        >
                          <Hash className="w-3 h-3" strokeWidth={1.5} />
                          <span>
                            p. {s.page_number || 1} ({Math.round((s.relevance_score || 0.9) * 100)}% match)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {isQuerying && (
                <div className="p-3 rounded-lg bg-canvas border border-hairline text-xs text-ink-secondary flex items-center gap-2">
                  <span className="w-3 h-3 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                  <span>Retrieving passages from {document.display_name}</span>
                </div>
              )}
            </div>

            <form onSubmit={handleSendQuery} className="pt-3 border-t border-hairline flex items-center gap-2">
              <input
                type="text"
                placeholder="Ask about this document"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                className="flex-1 h-9 px-3 text-sm rounded-lg bg-canvas border border-hairline text-ink placeholder-ink-muted focus:outline-none focus:border-accent"
              />
              <Button type="submit" size="sm" disabled={isQuerying || !queryInput.trim()} aria-label="Send query">
                <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
};
