import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Search,
  ExternalLink,
  Download,
  AlertCircle
} from "lucide-react";
import { docApi, chatApi } from "../services/api";
import type { Document, Conversation, Message, MessageSource } from "../types";
import { AIToolsHubModal } from "../components/ui/AIToolsHubModal";
import { AIProcessingIndicator } from "../components/ui/AIProcessingIndicator";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import { Button, Skeleton, FileTypeBadge } from "../components/ui/DesignSystem";
import { useToast } from "../context/ToastContext";

interface ChatPageProps {
  initialPrompt?: string;
  initialSelectedDocIds?: number[];
  onConsumeInitialPrompt?: () => void;
  onSelectDoc?: (docId: number) => void;
}

export const ChatPage: React.FC<ChatPageProps> = ({
  initialPrompt,
  initialSelectedDocIds,
  onConsumeInitialPrompt,
  onSelectDoc
}) => {
  const { toast } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);

  const [selectedDocIds, setSelectedDocIds] = useState<number[]>(initialSelectedDocIds || []);
  const [showDocSelector, setShowDocSelector] = useState(false);
  const [toolsModalOpen, setToolsModalOpen] = useState(false);
  const [showMobileThreads, setShowMobileThreads] = useState(false);
  const [threadSearch, setThreadSearch] = useState("");

  const [inputMsg, setInputMsg] = useState(initialPrompt || "");
  const [loading, setLoading] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState(true);

  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [deleteTargetConv, setDeleteTargetConv] = useState<Conversation | null>(null);
  const [deletingConv, setDeletingConv] = useState(false);

  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [hoveredSource, setHoveredSource] = useState<MessageSource | null>(null);
  const [expandedSourceIds, setExpandedSourceIds] = useState<Record<number, boolean>>({});
  const [chatError, setChatError] = useState<{ message: string; retryQuery: string } | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const docSelectorRef = useRef<HTMLDivElement | null>(null);
  const autoExecutedRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialSelectedDocIds && initialSelectedDocIds.length > 0) {
      setSelectedDocIds(initialSelectedDocIds);
    }
  }, [initialSelectedDocIds]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (docSelectorRef.current && !docSelectorRef.current.contains(e.target as Node)) {
        setShowDocSelector(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const data = await chatApi.listConversations();
      setConversations(data);
      setActiveConvId((prev) => (prev === null && data.length > 0 ? data[0].id : prev));
    } catch (err) {
      console.error("Failed fetching chat histories:", err);
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  const loadReadyDocuments = useCallback(async () => {
    try {
      const data = await docApi.list();
      setDocuments(data.filter((d) => d.status === "Ready"));
    } catch (err) {
      console.error("Failed loading ready document list:", err);
    }
  }, []);

  useEffect(() => {
    loadConversations();
    loadReadyDocuments();
  }, [loadConversations, loadReadyDocuments]);

  const loadMessages = useCallback(async (convId: number) => {
    setLoadingMessages(true);
    try {
      const data = await chatApi.listMessages(convId);
      setMessages(data);
    } catch (err) {
      console.error("Failed loading message thread details:", err);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (activeConvId !== null) {
      loadMessages(activeConvId);
    } else {
      setMessages([]);
    }
  }, [activeConvId, loadMessages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const executePromptQuery = useCallback(
    async (userText: string) => {
      if (!userText.trim() || loading) return;

      let targetConvId = activeConvId;
      if (targetConvId === null) {
        try {
          const titleHint = userText.trim().slice(0, 42) + (userText.trim().length > 42 ? "..." : "");
          const newChat = await chatApi.createConversation(titleHint || `Session ${conversations.length + 1}`);
          setConversations((prev) => [newChat, ...prev]);
          setActiveConvId(newChat.id);
          targetConvId = newChat.id;
        } catch (err: any) {
          toast({
            variant: "error",
            title: "Could not start conversation",
            description: err?.message || "Please try again."
          });
          return;
        }
      }

      setInputMsg("");
      setChatError(null);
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
        const errText = err?.message || "Unable to reach assistant endpoint.";
        setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
        setChatError({ message: errText, retryQuery: userText });
        toast({
          variant: "error",
          title: "Query failed",
          description: errText
        });
      } finally {
        setLoading(false);
      }
    },
    [activeConvId, conversations.length, loading, selectedDocIds, toast]
  );

  useEffect(() => {
    if (
      initialPrompt &&
      initialPrompt.trim() &&
      autoExecutedRef.current !== initialPrompt &&
      !loadingConvs
    ) {
      autoExecutedRef.current = initialPrompt;
      setInputMsg(initialPrompt);
      executePromptQuery(initialPrompt.trim());
      if (onConsumeInitialPrompt) onConsumeInitialPrompt();
    }
  }, [initialPrompt, loadingConvs, executePromptQuery, onConsumeInitialPrompt]);

  const handleCreateChat = async () => {
    try {
      const newChat = await chatApi.createConversation(`New session ${conversations.length + 1}`);
      setConversations((prev) => [newChat, ...prev]);
      setActiveConvId(newChat.id);
      setMessages([]);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Failed to create thread",
        description: err?.message || "Please try again."
      });
    }
  };

  const confirmDeleteChat = async () => {
    if (!deleteTargetConv) return;
    setDeletingConv(true);
    try {
      await chatApi.deleteConversation(deleteTargetConv.id);
      setConversations((prev) => prev.filter((c) => c.id !== deleteTargetConv.id));
      if (activeConvId === deleteTargetConv.id) {
        setActiveConvId(null);
      }
      toast({
        variant: "info",
        title: "Conversation deleted",
        description: deleteTargetConv.title
      });
      setDeleteTargetConv(null);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Delete failed",
        description: err?.message || "Could not delete conversation."
      });
    } finally {
      setDeletingConv(false);
    }
  };

  const handleRenameChat = async (id: number) => {
    if (!renameTitle.trim()) return;
    try {
      const updated = await chatApi.renameConversation(id, renameTitle);
      setConversations((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setRenamingId(null);
      toast({ variant: "success", title: "Conversation renamed" });
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Rename failed",
        description: err?.message || "Could not update title."
      });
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
    toast({ variant: "success", title: "Copied answer to clipboard" });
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

  const toggleExpandSource = (sourceId: number) => {
    setExpandedSourceIds((prev) => ({ ...prev, [sourceId]: !prev[sourceId] }));
  };

  const handleExportThread = () => {
    if (messages.length === 0) return;
    const title = activeThread?.title || "Iris AI Conversation";
    const mdLines: string[] = [`# ${title}`, ""];
    for (const msg of messages) {
      mdLines.push(`## ${msg.role === "user" ? "User" : `Assistant (${msg.model_name || "LLM"})`}`, "");
      mdLines.push(msg.content, "");
      if (msg.sources && msg.sources.length > 0) {
        mdLines.push("### Sources", "");
        msg.sources.forEach((s, idx) => {
          const docObj = documents.find((d) => d.id === s.document_id);
          const score = s.relevance_score != null ? `${Math.round(s.relevance_score * 100)}%` : "N/A";
          mdLines.push(
            `- **[Doc-${idx}]** ${docObj?.display_name || `Document #${s.document_id}`} (Page ${s.page_number ?? "—"}, ${score}): "${s.supporting_excerpt}"`
          );
        });
        mdLines.push("");
      }
    }
    const blob = new Blob([mdLines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9_-]+/gi, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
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
            <button
              type="button"
              key={index}
              onMouseEnter={() => setHoveredSource(targetSource)}
              onMouseLeave={() => setHoveredSource(null)}
              onClick={() => toggleExpandSource(targetSource.id)}
              className={`inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 rounded text-[11px] font-mono font-medium cursor-pointer transition-colors duration-150 align-baseline ${
                isHovered
                  ? "bg-accent text-accent-fg"
                  : "bg-accent-soft text-accent border border-accent/20"
              }`}
              title={`${docObj?.display_name || "Document"} (p. ${targetSource.page_number || 1})`}
            >
              {part}
            </button>
          );
        }
      }
      return part;
    });
  };

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(threadSearch.trim().toLowerCase())
  );

  const activeThread = conversations.find((c) => c.id === activeConvId);

  const suggestedQuestions = [
    {
      title: "Executive summary",
      prompt: "Provide a comprehensive executive summary highlighting core findings and takeaways."
    },
    {
      title: "Action items & owners",
      prompt: "Extract all action items, deliverables, and assigned owners from the documents."
    },
    {
      title: "Key dates & deadlines",
      prompt: "Extract all dates, deadlines, milestones, and schedule commitments."
    },
    {
      title: "Clarify terminology",
      prompt: "Identify technical jargon and acronyms in these documents and explain them clearly."
    }
  ];

  const renderThreadList = (onSelect?: () => void) => (
    <div className="flex flex-col h-full">
      <div className="p-3.5 border-b border-hairline space-y-2.5">
        <Button onClick={handleCreateChat} size="md" className="w-full justify-center">
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          <span>New conversation</span>
        </Button>

        <div className="relative">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Filter history..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-canvas border border-hairline focus:border-accent text-xs text-ink placeholder-ink-muted outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted flex items-center justify-between">
          <span>History</span>
          <span className="font-mono tabular-nums">{filteredConversations.length}</span>
        </div>

        {loadingConvs ? (
          <div className="p-2 space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-ink-muted">
            {conversations.length === 0 ? "No conversations yet" : "No matching threads"}
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isActive = activeConvId === conv.id;
            const isRenaming = renamingId === conv.id;

            return (
              <div
                key={conv.id}
                onClick={() => {
                  setActiveConvId(conv.id);
                  if (onSelect) onSelect();
                }}
                className={`group h-9 flex items-center justify-between px-2.5 rounded-lg text-xs cursor-pointer transition-colors ${
                  isActive
                    ? "bg-accent-soft text-accent font-medium"
                    : "text-ink-secondary hover:text-ink hover:bg-raised"
                }`}
              >
                <div className="flex items-center gap-2 truncate min-w-0">
                  <MessageSquare
                    className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-accent" : "text-ink-muted"}`}
                    strokeWidth={1.5}
                  />
                  {isRenaming ? (
                    <input
                      type="text"
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRenameChat(conv.id);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      className="bg-surface border border-accent rounded px-1.5 py-0.5 text-xs text-ink focus:outline-none w-32"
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
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRenameChat(conv.id);
                        }}
                        aria-label="Save rename"
                        className="p-1 text-[var(--positive)] hover:bg-surface rounded"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(null);
                        }}
                        aria-label="Cancel rename"
                        className="p-1 text-[var(--danger)] hover:bg-surface rounded"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(conv.id);
                          setRenameTitle(conv.title);
                        }}
                        aria-label="Rename conversation"
                        className="p-1 text-ink-muted hover:text-ink hover:bg-surface rounded"
                        title="Rename"
                      >
                        <Edit2 className="w-3 h-3" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTargetConv(conv);
                        }}
                        aria-label="Delete conversation"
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
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-canvas font-sans relative text-ink">
      {/* Mobile History Drawer */}
      <AnimatePresence>
        {showMobileThreads && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 z-40 md:hidden flex justify-start"
            onClick={() => setShowMobileThreads(false)}
          >
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-[82vw] max-w-xs h-full bg-sidebar border-r border-hairline flex flex-col"
            >
              <div className="px-4 py-3 border-b border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Conversations</h2>
                <button
                  type="button"
                  onClick={() => setShowMobileThreads(false)}
                  aria-label="Close history"
                  className="text-ink-muted hover:text-ink p-1 rounded-lg"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderThreadList(() => setShowMobileThreads(false))}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Conversation History Pane */}
      <aside className="hidden md:flex w-68 lg:w-72 border-r border-hairline flex-col bg-sidebar shrink-0 select-none">
        {renderThreadList()}
      </aside>

      {/* Main Assistant Workspace */}
      <div className="flex-1 flex flex-col justify-between min-w-0 bg-canvas">
        {/* Assistant Subheader */}
        <div className="h-14 px-4 sm:px-6 border-b border-hairline flex items-center justify-between bg-surface shrink-0 gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-ink truncate">
              {activeThread?.title || "New conversation"}
            </h1>
            <p className="text-[11px] text-ink-muted truncate">
              {selectedDocIds.length === 0
                ? `Searching all ${documents.length} ready documents`
                : `Scoped to ${selectedDocIds.length} selected ${
                    selectedDocIds.length === 1 ? "document" : "documents"
                  }`}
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
              <span>History</span>
            </Button>

            {messages.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportThread}
                title="Export conversation with citations"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Export</span>
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setToolsModalOpen(true)}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Workflows</span>
            </Button>

            {/* Document Scope Selector */}
            <div className="relative" ref={docSelectorRef}>
              <button
                type="button"
                onClick={() => setShowDocSelector((v) => !v)}
                className={`h-8 flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${
                  selectedDocIds.length > 0
                    ? "bg-accent-soft border-accent/30 text-accent"
                    : "bg-surface border-hairline text-ink-secondary hover:text-ink hover:bg-raised"
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="tabular-nums">
                  {selectedDocIds.length === 0
                    ? "All documents"
                    : `${selectedDocIds.length} scoped`}
                </span>
              </button>

              {showDocSelector && (
                <div className="absolute right-0 mt-2 w-80 bg-surface border border-hairline rounded-xl p-4 shadow-[var(--shadow-popover)] z-30 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-ink">Select document scope</h3>
                    {selectedDocIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDocIds([])}
                        className="text-[11px] font-medium text-accent hover:underline"
                      >
                        Reset to all
                      </button>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1">
                    {documents.length === 0 ? (
                      <p className="text-xs text-ink-muted py-3 text-center">
                        No ready documents in your library
                      </p>
                    ) : (
                      documents.map((doc) => (
                        <label
                          key={doc.id}
                          className="flex items-center gap-2.5 px-2.5 py-2 hover:bg-raised rounded-lg cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc.id)}
                            onChange={() => handleToggleDocSelect(doc.id)}
                            className="rounded border-hairline text-accent focus:ring-accent"
                          />
                          <FileTypeBadge fileType={doc.file_type} />
                          <span className="truncate text-ink flex-1" title={doc.display_name}>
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
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loadingMessages ? (
            <div className="max-w-3xl mx-auto space-y-5 py-4">
              <Skeleton className="h-14 w-2/3 ml-auto" />
              <Skeleton className="h-36 w-5/6" />
              <Skeleton className="h-24 w-3/4" />
            </div>
          ) : messages.length === 0 && !loading ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-6 py-8">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-surface border border-hairline text-accent flex items-center justify-center mx-auto shadow-[var(--shadow-card)]">
                  <MessageSquare className="w-5 h-5" strokeWidth={1.5} />
                </div>
                <h2 className="text-lg font-semibold text-ink tracking-tight">
                  Ask your documents
                </h2>
                <p className="text-[13px] text-ink-secondary max-w-md mx-auto">
                  Answers are grounded in your indexed documents and include source references, page numbers, and expandable excerpts.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left w-full">
                {suggestedQuestions.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => executePromptQuery(item.prompt)}
                    className="p-3.5 rounded-xl bg-surface border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/40 shadow-[var(--shadow-card)] transition-colors text-left space-y-1"
                  >
                    <div className="text-xs font-semibold text-ink">{item.title}</div>
                    <div className="text-[11px] text-ink-muted line-clamp-2">{item.prompt}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6 pb-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className={`flex items-start gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-accent-soft border border-accent/20 flex items-center justify-center text-[11px] font-mono font-semibold text-accent shrink-0 mt-0.5">
                        AI
                      </div>
                    )}

                    <div className={`${isUser ? "max-w-[82%]" : "flex-1 min-w-0"} space-y-3`}>
                      {/* Message Card */}
                      <div
                        className={`rounded-xl p-4 text-[13.5px] leading-relaxed border break-words ${
                          isUser
                            ? "bg-accent border-transparent text-accent-fg font-medium shadow-[0_1px_2px_rgba(36,88,199,0.2)]"
                            : "bg-surface border-hairline text-ink shadow-[var(--shadow-card)]"
                        }`}
                      >
                        {isUser ? (
                          <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                        ) : (
                          <div className="whitespace-pre-wrap break-words">
                            {renderMessageContent(msg.content, msg.sources)}
                          </div>
                        )}

                        {!isUser && (
                          <div className="mt-3 pt-2.5 border-t border-hairline flex items-center justify-between gap-2 text-xs text-ink-muted">
                            <span className="text-[11px] font-mono">
                              {msg.model_name || "Assistant"}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg.id, msg.content)}
                                className="flex items-center gap-1 px-2 py-1 rounded-md bg-canvas border border-hairline hover:text-ink hover:border-[var(--border-strong)] transition-colors"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="w-3 h-3 text-[var(--positive)]" strokeWidth={2} />
                                ) : (
                                  <Copy className="w-3 h-3" strokeWidth={1.5} />
                                )}
                                <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleRegenerate}
                                className="flex items-center gap-1 px-2 py-1 rounded-md bg-canvas border border-hairline hover:text-ink hover:border-[var(--border-strong)] transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" strokeWidth={1.5} />
                                <span>Regenerate</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Visually Distinct Citations & Retrieved Context Section */}
                      {!isUser && msg.sources && msg.sources.length > 0 && (
                        <div className="rounded-xl bg-canvas border border-hairline p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5 text-accent" strokeWidth={1.75} />
                              <span className="tabular-nums">
                                Grounded Citations ({msg.sources.length})
                              </span>
                            </div>
                            <span className="text-[11px] text-ink-muted">
                              Expand any card to inspect retrieved context
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-2">
                            {msg.sources.map((src, idx) => {
                              const isHovered = hoveredSource?.id === src.id;
                              const isExpanded = !!expandedSourceIds[src.id];
                              const docObj = documents.find((d) => d.id === src.document_id);

                              const relScore = src.relevance_score;
                              const confidencePercent =
                                relScore !== null && relScore !== undefined
                                  ? Math.round(relScore * 100)
                                  : null;

                              let badgeStyle =
                                "bg-[var(--positive-soft)] text-[var(--positive)] border-[var(--positive)]/20";
                              if (confidencePercent === null) {
                                badgeStyle = "bg-raised text-ink-muted border-hairline";
                              } else if (confidencePercent < 70) {
                                badgeStyle =
                                  "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/20";
                              } else if (confidencePercent < 85) {
                                badgeStyle = "bg-accent-soft text-accent border-accent/20";
                              }

                              return (
                                <div
                                  key={src.id}
                                  onMouseEnter={() => setHoveredSource(src)}
                                  onMouseLeave={() => setHoveredSource(null)}
                                  className={`rounded-lg border p-3 transition-colors duration-150 ${
                                    isHovered
                                      ? "bg-surface border-accent/40 shadow-[var(--shadow-card)]"
                                      : "bg-surface border-hairline"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-accent-soft text-accent border border-accent/20 shrink-0">
                                        [Doc-{idx}]
                                      </span>
                                      <FileText
                                        className="w-3.5 h-3.5 text-ink-muted shrink-0"
                                        strokeWidth={1.5}
                                      />
                                      <span
                                        className="text-xs font-medium text-ink truncate max-w-[180px] sm:max-w-[260px]"
                                        title={docObj?.display_name || `Document #${src.document_id}`}
                                      >
                                        {docObj?.display_name || `Document #${src.document_id}`}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="text-[11px] font-mono text-ink-secondary tabular-nums px-1.5 py-0.5 rounded bg-canvas border border-hairline">
                                        Page {src.page_number !== null ? src.page_number : "—"}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[11px] font-mono border tabular-nums ${badgeStyle}`}
                                      >
                                        {confidencePercent !== null ? `${confidencePercent}%` : "N/A"}
                                      </span>
                                      {src.document_id && onSelectDoc && (
                                        <button
                                          type="button"
                                          onClick={() => onSelectDoc(src.document_id!)}
                                          title="Open in Document Viewer"
                                          aria-label="Open source document"
                                          className="p-1 rounded text-ink-muted hover:text-accent hover:bg-raised transition-colors"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="mt-2 pt-2 border-t border-hairline/70">
                                    <p
                                      className={`text-xs text-ink-secondary leading-relaxed border-l-2 border-accent/35 pl-2.5 ${
                                        isExpanded ? "whitespace-pre-wrap" : "line-clamp-2"
                                      }`}
                                    >
                                      "{src.supporting_excerpt}"
                                    </p>

                                    <button
                                      type="button"
                                      onClick={() => toggleExpandSource(src.id)}
                                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                                    >
                                      {isExpanded ? (
                                        <>
                                          <ChevronUp className="w-3 h-3" strokeWidth={1.75} />
                                          <span>Collapse retrieved context</span>
                                        </>
                                      ) : (
                                        <>
                                          <ChevronDown className="w-3 h-3" strokeWidth={1.75} />
                                          <span>Expand retrieved context</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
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
                  <div className="w-7 h-7 rounded-lg bg-accent-soft border border-accent/20 flex items-center justify-center text-[11px] font-mono font-semibold text-accent shrink-0 mt-0.5">
                    AI
                  </div>
                  <AIProcessingIndicator label="Retrieving citations & generating response" />
                </div>
              )}

              {chatError && (
                <div className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/25 flex items-center justify-between gap-3 text-xs text-[var(--danger)]">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{chatError.message}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => executePromptQuery(chatError.retryQuery)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Retry</span>
                  </Button>
                </div>
              )}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Composer */}
        <div className="p-4 border-t border-hairline bg-surface shrink-0">
          <form onSubmit={handleSend} className="max-w-3xl mx-auto space-y-2">
            <div className="flex items-end gap-2.5">
              <textarea
                rows={1}
                disabled={loading}
                value={inputMsg}
                onChange={(e) => setInputMsg(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend(e);
                  }
                }}
                placeholder={
                  activeConvId === null
                    ? "Ask a question to start a new conversation..."
                    : "Ask a question about your documents... (Enter to send, Shift+Enter for new line)"
                }
                className="flex-1 min-h-[42px] max-h-32 bg-canvas border border-hairline focus:border-accent rounded-lg px-3.5 py-2.5 text-[13px] text-ink placeholder-ink-muted outline-none transition-colors disabled:opacity-50 resize-none"
              />
              <Button
                type="submit"
                disabled={loading || !inputMsg.trim()}
                size="md"
                className="h-[42px] px-4 shrink-0"
                aria-label="Send question"
              >
                <Send className="w-4 h-4" strokeWidth={1.75} />
                <span className="hidden sm:inline">Send</span>
              </Button>
            </div>
          </form>
        </div>
      </div>

      <AIToolsHubModal
        isOpen={toolsModalOpen}
        onClose={() => setToolsModalOpen(false)}
        onRunTool={(query) => executePromptQuery(query)}
      />

      <ConfirmModal
        isOpen={!!deleteTargetConv}
        title="Delete conversation"
        description={`Permanently delete "${deleteTargetConv?.title}" and all of its messages and citations?`}
        confirmLabel="Delete conversation"
        isLoading={deletingConv}
        onConfirm={confirmDeleteChat}
        onCancel={() => setDeleteTargetConv(null)}
      />
    </div>
  );
};

export default ChatPage;
