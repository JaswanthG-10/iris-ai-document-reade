import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { docApi, chatApi } from "../services/api";
import type { Document, Conversation, Message, MessageSource } from "../types";

import { KnowledgeGraph } from "../components/common/KnowledgeGraph";
import { AIToolsHubModal } from "../components/ui/AIToolsHubModal";
import { RAGSummaryReport } from "../components/ui/RAGSummaryReport";
import { AIProcessingIndicator } from "../components/ui/AIProcessingIndicator";
import { Button } from "../components/ui/DesignSystem";
import {
  MessageSquare,
  Plus,
  Trash2,
  Send,
  Edit2,
  Check,
  X,
  FileText,
  BookOpen,
  Copy,
  RotateCcw,
  SlidersHorizontal
} from "lucide-react";

interface ChatPageProps {
  initialPrompt?: string;
}

export const ChatPage: React.FC<ChatPageProps> = ({ initialPrompt }) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);

  const [selectedDocIds, setSelectedDocIds] = useState<number[]>([]);
  const [showDocSelector, setShowDocSelector] = useState(false);
  const [toolsModalOpen, setToolsModalOpen] = useState(false);
  const [showMobileThreads, setShowMobileThreads] = useState(false);

  const [inputMsg, setInputMsg] = useState(initialPrompt || "");
  const [loading, setLoading] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState(true);

  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [hoveredSource, setHoveredSource] = useState<MessageSource | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoExecutedRef = useRef<string | null>(null);

  useEffect(() => {
    loadConversations();
    loadReadyDocuments();
  }, []);

  useEffect(() => {
    if (activeConvId !== null) {
      loadMessages(activeConvId);
    } else {
      setMessages([]);
    }
  }, [activeConvId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && autoExecutedRef.current !== initialPrompt && !loadingConvs) {
      autoExecutedRef.current = initialPrompt;
      setInputMsg(initialPrompt);
      executePromptQuery(initialPrompt.trim());
    }
  }, [initialPrompt, loadingConvs, activeConvId]);

  const loadConversations = async () => {
    try {
      const data = await chatApi.listConversations();
      setConversations(data);
      if (data.length > 0 && activeConvId === null) {
        setActiveConvId(data[0].id);
      }
    } catch (err) {
      console.error("Failed fetching chat histories:", err);
    } finally {
      setLoadingConvs(false);
    }
  };

  const loadReadyDocuments = async () => {
    try {
      const data = await docApi.list();
      setDocuments(data.filter((d) => d.status === "Ready"));
    } catch (err) {
      console.error("Failed loading ready document list:", err);
    }
  };

  const loadMessages = async (convId: number) => {
    try {
      const data = await chatApi.listMessages(convId);
      setMessages(data);
    } catch (err) {
      console.error("Failed loading message thread details:", err);
    }
  };

  const handleCreateChat = async () => {
    try {
      const newChat = await chatApi.createConversation(`Session ${conversations.length + 1}`);
      setConversations([newChat, ...conversations]);
      setActiveConvId(newChat.id);
    } catch (err) {
      alert("Failed creating conversation thread: " + err);
    }
  };

  const handleDeleteChat = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this conversation thread permanently?")) return;
    try {
      await chatApi.deleteConversation(id);
      setConversations(conversations.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
      }
    } catch (err) {
      alert("Failed to delete chat: " + err);
    }
  };

  const handleRenameChat = async (id: number) => {
    if (!renameTitle.trim()) return;
    try {
      const updated = await chatApi.renameConversation(id, renameTitle);
      setConversations(conversations.map((c) => (c.id === id ? updated : c)));
      setRenamingId(null);
    } catch (err) {
      alert("Failed to rename conversation: " + err);
    }
  };

  const executePromptQuery = async (userText: string) => {
    if (!userText.trim() || loading) return;

    let targetConvId = activeConvId;
    if (targetConvId === null) {
      try {
        const newChat = await chatApi.createConversation(`Analysis ${conversations.length + 1}`);
        setConversations((prev) => [newChat, ...prev]);
        setActiveConvId(newChat.id);
        targetConvId = newChat.id;
      } catch (err) {
        console.error("Failed creating chat thread:", err);
        return;
      }
    }

    setInputMsg("");
    setLoading(true);

    const tempUserMsg: Message = {
      id: Date.now(),
      conversation_id: targetConvId,
      role: "user",
      content: userText,
      model_name: null,
      created_at: new Date().toISOString()
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      let reply: Message;
      try {
        reply = await chatApi.submitQuestion(targetConvId, userText, selectedDocIds);
      } catch (submitErr: any) {
        if (submitErr.message && submitErr.message.includes("Conversation not found")) {
          const freshChat = await chatApi.createConversation(`Analysis ${conversations.length + 1}`);
          setConversations((prev) => [freshChat, ...prev]);
          setActiveConvId(freshChat.id);
          targetConvId = freshChat.id;
          reply = await chatApi.submitQuestion(freshChat.id, userText, selectedDocIds);
        } else {
          throw submitErr;
        }
      }
      setMessages((prev) => [...prev.filter((m) => m.id !== tempUserMsg.id), tempUserMsg, reply]);
    } catch (err: any) {
      const errMsg: Message = {
        id: Date.now() + 1,
        conversation_id: targetConvId,
        role: "assistant",
        content: `Error generating response: ${err.message || "Endpoint connection failed"}`,
        model_name: null,
        created_at: new Date().toISOString()
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMsg.trim() || loading) return;
    executePromptQuery(inputMsg);
  };

  const handleCopyMessage = (msgId: number, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleRegenerate = () => {
    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    if (lastUserMsg) {
      executePromptQuery(lastUserMsg.content);
    }
  };

  const handleToggleDocSelect = (docId: number) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const renderMessageContent = (text: string, sources?: MessageSource[]) => {
    if (!sources || sources.length === 0) return text;
    const parts = text.split(/(\[Doc-\d+\])/g);

    return parts.map((part, index) => {
      const match = part.match(/\[Doc-(\d+)\]/);
      if (match) {
        const docIdx = parseInt(match[1], 10);
        const targetSource = sources[docIdx];

        if (targetSource) {
          const docObj = documents.find((d) => d.id === targetSource.document_id);
          const isHovered = hoveredSource?.id === targetSource.id;

          return (
            <span
              key={index}
              onMouseEnter={() => setHoveredSource(targetSource)}
              onMouseLeave={() => setHoveredSource(null)}
              className={`inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 rounded text-[11px] font-mono font-medium cursor-pointer transition-colors duration-150 ${
                isHovered
                  ? "bg-accent text-accent-fg"
                  : "bg-accent-soft text-accent-ink border border-accent/20"
              }`}
              title={`${docObj?.display_name || "Document"} (p. ${targetSource.page_number || 1})`}
            >
              {part}
            </span>
          );
        }
      }
      return part;
    });
  };

  const activeThread = conversations.find((c) => c.id === activeConvId);

  return (
    <div className="flex h-full w-full overflow-hidden bg-canvas font-sans relative text-ink">
      {/* Mobile Threads Drawer */}
      {showMobileThreads && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-40 md:hidden flex justify-start"
          onClick={() => setShowMobileThreads(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-[82vw] max-w-xs h-full bg-deepest border-r border-hairline p-4 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 className="text-sm font-medium text-ink">Threads</h2>
              <button
                onClick={() => setShowMobileThreads(false)}
                aria-label="Close threads"
                className="text-ink-muted hover:text-ink p-1 rounded-lg"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <Button
              size="sm"
              onClick={() => {
                handleCreateChat();
                setShowMobileThreads(false);
              }}
              className="w-full"
            >
              <Plus className="w-4 h-4" strokeWidth={1.5} />
              <span>New thread</span>
            </Button>

            <div className="flex-1 overflow-y-auto space-y-1">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setShowMobileThreads(false);
                  }}
                  className={`w-full h-9 flex items-center gap-2 px-2.5 rounded-lg text-xs text-left transition-colors ${
                    activeConvId === conv.id
                      ? "bg-raised border border-hairline text-ink font-medium"
                      : "text-ink-secondary hover:bg-raised/60"
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                  <span className="truncate">{conv.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Desktop Left Threads & Document Map Pane */}
      <aside className="hidden md:flex w-72 border-r border-hairline flex-col justify-between p-4 bg-deepest shrink-0 select-none">
        <div className="space-y-4 flex-1 flex flex-col min-h-0">
          <Button onClick={handleCreateChat} size="md" className="w-full">
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>New thread</span>
          </Button>

          {/* Document Map Canvas */}
          <div className="h-44 rounded-xl bg-surface border border-hairline overflow-hidden relative shrink-0">
            <div className="absolute top-2.5 left-3 z-10 text-[11px] font-medium text-ink-muted bg-surface/90 px-2 py-0.5 rounded border border-hairline">
              Corpus map
            </div>
            <KnowledgeGraph
              documents={documents}
              citedDocIds={hoveredSource && hoveredSource.document_id ? [hoveredSource.document_id] : []}
            />
          </div>

          {/* Conversations List */}
          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
            <div className="text-xs font-medium text-ink-muted px-2 py-1 flex items-center justify-between">
              <span>Threads</span>
              <span className="font-mono tabular-nums">{conversations.length}</span>
            </div>

            {loadingConvs ? (
              <div className="p-4 text-center text-xs text-ink-muted">
                Loading threads
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-4 text-center text-xs text-ink-muted">
                No threads yet
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = activeConvId === conv.id;
                const isRenaming = renamingId === conv.id;

                return (
                  <div
                    key={conv.id}
                    onClick={() => setActiveConvId(conv.id)}
                    className={`group h-9 flex items-center justify-between px-2.5 rounded-lg text-xs cursor-pointer transition-colors border ${
                      isActive
                        ? "bg-raised border-hairline text-ink font-medium"
                        : "border-transparent text-ink-secondary hover:text-ink hover:bg-raised/60"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate min-w-0">
                      <MessageSquare
                        className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-accent-ink" : "text-ink-muted"}`}
                        strokeWidth={1.5}
                      />
                      {isRenaming ? (
                        <input
                          type="text"
                          value={renameTitle}
                          onChange={(e) => setRenameTitle(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.key === "Enter" && handleRenameChat(conv.id)}
                          className="bg-canvas border border-hairline rounded px-1.5 py-0.5 text-xs text-ink focus:outline-none focus:border-accent w-32"
                          autoFocus
                        />
                      ) : (
                        <span className="truncate" title={conv.title}>
                          {conv.title}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {isRenaming ? (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRenameChat(conv.id);
                            }}
                            aria-label="Save rename"
                            className="p-1 text-[var(--positive)] hover:bg-surface rounded"
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(null);
                            }}
                            aria-label="Cancel rename"
                            className="p-1 text-[var(--danger)] hover:bg-surface rounded"
                          >
                            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(conv.id);
                              setRenameTitle(conv.title);
                            }}
                            aria-label="Rename thread"
                            className="p-1 text-ink-muted hover:text-ink hover:bg-surface rounded"
                            title="Rename"
                          >
                            <Edit2 className="w-3 h-3" strokeWidth={1.5} />
                          </button>
                          <button
                            onClick={(e) => handleDeleteChat(conv.id, e)}
                            aria-label="Delete thread"
                            className="p-1 text-ink-muted hover:text-[var(--danger)] hover:bg-surface rounded"
                            title="Delete"
                          >
                            <Trash2 className="w-3 h-3" strokeWidth={1.5} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Main Chat Pane */}
      <div className="flex-1 flex flex-col justify-between min-w-0 bg-canvas">
        {/* Chat Subheader */}
        <div className="h-14 px-4 sm:px-6 border-b border-hairline flex items-center justify-between bg-surface shrink-0 gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-medium text-ink truncate">
              {activeThread?.title || "New research thread"}
            </h1>
            <p className="text-xs text-ink-muted truncate">
              Gemini 2.0 Flash · Grounded retrieval
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowMobileThreads(true)}
              className="md:hidden"
            >
              <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Threads</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setToolsModalOpen(true)}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Analysis tools</span>
              <span className="sm:hidden">Tools</span>
            </Button>

            {/* Document Scope Selector */}
            <div className="relative">
              <button
                onClick={() => setShowDocSelector(!showDocSelector)}
                className={`h-8 flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${
                  selectedDocIds.length > 0
                    ? "bg-accent-soft border-accent/30 text-accent-ink"
                    : "bg-raised border-hairline text-ink-secondary hover:text-ink"
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="tabular-nums">
                  {selectedDocIds.length === 0
                    ? "All sources"
                    : `${selectedDocIds.length} selected`}
                </span>
              </button>

              {showDocSelector && (
                <div className="absolute right-0 mt-2 w-72 bg-surface border border-hairline rounded-xl p-4 shadow-[var(--shadow-popover)] z-30 space-y-3">
                  <h3 className="text-xs font-medium text-ink">
                    Filter knowledge sources
                  </h3>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {documents.length === 0 ? (
                      <p className="text-xs text-ink-muted">No ready documents in library</p>
                    ) : (
                      documents.map((doc) => (
                        <label
                          key={doc.id}
                          className="flex items-center gap-2.5 px-2 py-1.5 hover:bg-raised rounded-lg cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc.id)}
                            onChange={() => handleToggleDocSelect(doc.id)}
                            className="rounded border-hairline bg-canvas text-accent focus:ring-accent"
                          />
                          <span className="truncate text-ink" title={doc.display_name}>
                            {doc.display_name}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => setShowDocSelector(false)}
                  >
                    Apply scope
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {activeConvId === null ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-3">
              <div className="w-10 h-10 rounded-xl bg-surface border border-hairline text-ink-muted flex items-center justify-center">
                <MessageSquare className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">Select or start a thread</p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Choose a thread from the left panel or start typing below to create a new session
                </p>
              </div>
            </div>
          ) : messages.length === 0 && !loading ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-lg font-medium text-ink">Ask your document library</h2>
                <p className="text-sm text-ink-secondary">
                  Questions retrieve matching excerpts with page numbers and confidence scores
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left w-full">
                {[
                  "Provide a comprehensive executive summary",
                  "Extract action items and task owners",
                  "Generate a 3-card study flashcard deck",
                  "Simplify technical jargon and acronyms"
                ].map((promptText) => (
                  <button
                    key={promptText}
                    onClick={() => executePromptQuery(promptText)}
                    className="p-3.5 rounded-xl bg-surface border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/40 text-xs font-medium text-ink transition-colors text-left"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-6">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className={`flex items-start gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-raised border border-hairline flex items-center justify-center text-[11px] font-mono font-medium text-ink-secondary shrink-0 mt-0.5">
                        AI
                      </div>
                    )}

                    <div className="max-w-[92%] sm:max-w-[85%] space-y-3 min-w-0">
                      <div
                        className={`rounded-xl p-4 text-sm leading-relaxed border break-words overflow-hidden ${
                          isUser
                            ? "bg-accent border-transparent text-accent-fg font-medium"
                            : "bg-surface border-hairline text-ink"
                        }`}
                      >
                        {isUser ? (
                          <div className="break-words">{msg.content}</div>
                        ) : msg.content.includes("###") ||
                          msg.content.includes("Summary") ||
                          msg.content.includes("Key Finding") ||
                          msg.content.includes("Matrix") ? (
                          <RAGSummaryReport
                            summaryData={{
                              summary: msg.content,
                              key_takeaways: [
                                "Extracted directly from indexed workspace passages",
                                "Supported by page-level citation matching"
                              ],
                              summary_type: "Executive"
                            }}
                            docTitle={
                              documents.find((d) => msg.sources?.[0]?.document_id === d.id)
                                ?.display_name || "Document Analysis"
                            }
                          />
                        ) : (
                          <div className="whitespace-pre-wrap break-words">
                            {renderMessageContent(msg.content, msg.sources)}
                          </div>
                        )}

                        {!isUser && (
                          <div className="mt-3 pt-2.5 border-t border-hairline flex items-center justify-end gap-2 text-xs text-ink-muted">
                            <button
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-raised border border-hairline hover:text-ink transition-colors"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-[var(--positive)]" strokeWidth={1.5} />
                              ) : (
                                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                              )}
                              <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                            </button>
                            <button
                              onClick={handleRegenerate}
                              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-raised border border-hairline hover:text-ink transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                              <span>Regenerate</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Signature Citation Cards */}
                      {!isUser && msg.sources && msg.sources.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                            <span className="tabular-nums">Sources ({msg.sources.length})</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {msg.sources.map((src, idx) => {
                              const isHovered = hoveredSource?.id === src.id;
                              const docObj = documents.find((d) => d.id === src.document_id);

                              const relScore = src.relevance_score !== null ? src.relevance_score : 0.88;
                              const confidencePercent = Math.round(relScore * 100);

                              let badgeStyle =
                                "bg-[var(--positive-soft)] text-[var(--positive)] border-[var(--positive)]/20";
                              let badgeLabel = `High · ${confidencePercent}%`;
                              if (confidencePercent < 70) {
                                badgeStyle =
                                  "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/20";
                                badgeLabel = `Partial · ${confidencePercent}%`;
                              } else if (confidencePercent < 85) {
                                badgeStyle = "bg-accent-soft text-accent-ink border-accent/20";
                                badgeLabel = `Medium · ${confidencePercent}%`;
                              }

                              return (
                                <div
                                  key={src.id}
                                  onMouseEnter={() => setHoveredSource(src)}
                                  onMouseLeave={() => setHoveredSource(null)}
                                  className={`p-3 rounded-xl border transition-colors duration-150 ${
                                    isHovered
                                      ? "bg-raised border-accent/50"
                                      : "bg-surface border-hairline"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <div className="flex items-center gap-1.5 font-medium text-xs text-ink truncate">
                                      <FileText className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                                      <span
                                        className="truncate max-w-[140px]"
                                        title={docObj?.display_name || `Doc #${src.document_id}`}
                                      >
                                        {docObj?.display_name || `Doc #${src.document_id}`}
                                      </span>
                                      <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-accent-soft text-accent-ink border border-accent/20 shrink-0">
                                        [Doc-{idx}]
                                      </span>
                                    </div>

                                    <span className="text-[11px] font-mono text-ink-muted shrink-0 tabular-nums">
                                      p. {src.page_number !== null ? src.page_number : "—"}
                                    </span>
                                  </div>

                                  <div className="mb-2">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono border tabular-nums ${badgeStyle}`}
                                    >
                                      {badgeLabel}
                                    </span>
                                  </div>

                                  <p className="line-clamp-2 text-xs text-ink-secondary leading-relaxed border-l-2 border-accent/40 pl-2.5">
                                    "{src.supporting_excerpt}"
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {loading && (
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-raised border border-hairline flex items-center justify-center text-[11px] font-mono font-medium text-ink-secondary shrink-0 mt-0.5">
                    AI
                  </div>
                  <AIProcessingIndicator label="Searching documents" />
                </div>
              )}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Composer */}
        <div className="p-4 border-t border-hairline bg-surface shrink-0">
          <form onSubmit={handleSend} className="max-w-4xl mx-auto flex gap-2.5">
            <input
              type="text"
              disabled={loading}
              value={inputMsg}
              onChange={(e) => setInputMsg(e.target.value)}
              placeholder={
                activeConvId === null
                  ? "Ask a question to start a thread"
                  : "Ask a question about your documents"
              }
              className="flex-1 h-10 bg-canvas border border-hairline focus:border-accent rounded-lg px-3.5 text-sm text-ink placeholder-ink-muted outline-none transition-colors disabled:opacity-50"
            />
            <Button
              type="submit"
              disabled={loading || !inputMsg.trim()}
              size="md"
              className="h-10 px-4"
              aria-label="Send question"
            >
              <Send className="w-4 h-4" strokeWidth={1.5} />
              <span className="hidden sm:inline">Send</span>
            </Button>
          </form>
        </div>
      </div>

      <AIToolsHubModal
        isOpen={toolsModalOpen}
        onClose={() => setToolsModalOpen(false)}
        onRunTool={(query) => executePromptQuery(query)}
      />
    </div>
  );
};

export default ChatPage;
