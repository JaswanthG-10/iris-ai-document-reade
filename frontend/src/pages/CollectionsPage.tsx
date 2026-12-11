import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Layers,
  Plus,
  Trash2,
  Upload,
  FileText,
  Scale,
  AlignLeft,
  SlidersHorizontal,
  ArrowRight,
  CheckCircle2,
  BookOpen,
  ListChecks,
  HelpCircle,
  Clock,
  PhoneCall,
  Search
} from "lucide-react";
import { chatApi } from "../services/api";
import type { Document, Message, Collection } from "../types";
import { useCollections } from "../context/CollectionsContext";
import { useToast } from "../context/ToastContext";
import {
  Button,
  Card,
  FileTypeBadge,
  StatusBadge,
  EmptyStateBlock
} from "../components/ui/DesignSystem";
import { RAGSummaryReport } from "../components/ui/RAGSummaryReport";
import { ConfirmModal } from "../components/ui/ConfirmModal";

interface CollectionsPageProps {
  documents: Document[];
  onSelectDoc: (docId: number) => void;
  onOpenUpload: (defaultCollectionId?: string) => void;
  onSelectPrompt: (promptQuery: string, docIds?: number[]) => void;
}

type StudioTab = "collections" | "summarize" | "compare" | "workflows";

export const CollectionsPage: React.FC<CollectionsPageProps> = ({
  documents,
  onSelectDoc,
  onOpenUpload,
  onSelectPrompt
}) => {
  const { collections, docCollections, createCollection, deleteCollection } = useCollections();
  const { toast } = useToast();

  const [activeSubTab, setActiveSubTab] = useState<StudioTab>("collections");

  // Collections State
  const [selectedColId, setSelectedColId] = useState<string>(collections[0]?.id || "");
  const [showNewColForm, setShowNewColForm] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newColDesc, setNewColDesc] = useState("");
  const [newColColor, setNewColColor] = useState<Collection["color"]>("blue");
  const [colToDelete, setColToDelete] = useState<Collection | null>(null);

  // Summarization Studio State
  const readyDocs = useMemo(() => documents.filter((d) => d.status === "Ready"), [documents]);
  const [summaryDocId, setSummaryDocId] = useState<string>("all");
  const [summaryStyle, setSummaryStyle] = useState<
    "Executive" | "Bullet" | "Academic" | "Business" | "One-line"
  >("Executive");
  const [summarizing, setSummarizing] = useState(false);
  const [summaryResult, setSummaryResult] = useState<Message | null>(null);

  // Comparison State
  const [compareDocIds, setCompareDocIds] = useState<number[]>([]);
  const [compareFocus, setCompareFocus] = useState("");
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<Message | null>(null);

  // Workflows State
  const [workflowSearch, setWorkflowSearch] = useState("");
  const [workflowCategory, setWorkflowCategory] = useState("All");

  const activeCollection = collections.find((c) => c.id === selectedColId) || collections[0];

  const docsInActiveCollection = useMemo(() => {
    if (!activeCollection) return [];
    return documents.filter((d) => docCollections[d.id] === activeCollection.id);
  }, [documents, docCollections, activeCollection]);

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    const created = createCollection(newColName, newColDesc, newColColor);
    setSelectedColId(created.id);
    setNewColName("");
    setNewColDesc("");
    setShowNewColForm(false);
    toast({
      variant: "success",
      title: "Collection created",
      description: created.name
    });
  };

  const handleConfirmDeleteCollection = () => {
    if (!colToDelete) return;
    deleteCollection(colToDelete.id);
    if (selectedColId === colToDelete.id) {
      const remaining = collections.filter((c) => c.id !== colToDelete.id);
      setSelectedColId(remaining[0]?.id || "");
    }
    toast({ variant: "info", title: "Collection removed", description: colToDelete.name });
    setColToDelete(null);
  };

  const handleRunSummarization = async () => {
    if (readyDocs.length === 0 || summarizing) return;
    setSummarizing(true);
    setSummaryResult(null);

    const stylePromptMap: Record<typeof summaryStyle, string> = {
      Executive: "Provide a comprehensive executive summary highlighting core findings and takeaways.",
      Bullet: "Summarize the key points in a structured bullet-point breakdown.",
      Academic: "Provide an academic summary detailing methodology, evidence, and conclusions.",
      Business: "Provide a business briefing covering operational metrics, risks, and outcomes.",
      "One-line": "Provide a one-line executive summary capturing the core thesis."
    };

    try {
      const docScope = summaryDocId === "all" ? undefined : [Number(summaryDocId)];
      const docName =
        summaryDocId === "all"
          ? "Workspace Corpus"
          : readyDocs.find((d) => d.id === Number(summaryDocId))?.display_name || "Document";

      const conv = await chatApi.createConversation(`Summary: ${docName}`);
      const reply = await chatApi.submitQuestion(conv.id, stylePromptMap[summaryStyle], docScope);
      setSummaryResult(reply);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Summarization failed",
        description: err?.message || "Please verify backend connection."
      });
    } finally {
      setSummarizing(false);
    }
  };

  const handleToggleCompareDoc = (id: number) => {
    setCompareDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRunComparison = async () => {
    if (compareDocIds.length < 2 || comparing) return;
    setComparing(true);
    setCompareResult(null);

    const prompt = compareFocus.trim()
      ? `Compare the selected documents specifically focusing on: ${compareFocus.trim()}. Highlight differences, overlaps, and key contrasts with citations.`
      : "Perform a comparative analysis contrasting key differences, overlaps, and conflicting points across the selected documents.";

    try {
      const conv = await chatApi.createConversation(`Compare (${compareDocIds.length} docs)`);
      const reply = await chatApi.submitQuestion(conv.id, prompt, compareDocIds);
      setCompareResult(reply);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Comparison failed",
        description: err?.message || "Could not compare selected documents."
      });
    } finally {
      setComparing(false);
    }
  };

  const workflowItems = [
    {
      id: "summarize",
      title: "Executive document summary",
      category: "Executive",
      icon: FileText,
      description: "Produce a structured summary covering core findings, takeaways, and main objectives.",
      prompt: "Summarize this document and present a comprehensive executive summary."
    },
    {
      id: "action-items",
      title: "Action items and owners",
      category: "Tasks",
      icon: ListChecks,
      description: "Identify deliverables, next steps, assigned owners, and operational follow-ups.",
      prompt: "Extract all key action items, tasks, next steps, and deliverables mentioned in this document."
    },
    {
      id: "explain-jargon",
      title: "Plain-language glossary",
      category: "Extraction",
      icon: BookOpen,
      description: "Detect technical terms and acronyms and explain them in straightforward language.",
      prompt: "Identify complex technical terms or acronyms in this document and explain them in plain language."
    },
    {
      id: "generate-faq",
      title: "Structured FAQ",
      category: "Extraction",
      icon: HelpCircle,
      description: "Construct five frequently asked questions answered directly from document text.",
      prompt: "Generate a structured FAQ list of the top 5 questions answered in this document with concise verified answers."
    },
    {
      id: "compare-docs",
      title: "Cross-document comparison",
      category: "Analysis",
      icon: Scale,
      description: "Contrast agreements, specifications, overlaps, and conflicting statements across files.",
      prompt: "Perform a comparative analysis contrasting key differences, overlaps, and points across the documents."
    },
    {
      id: "find-deadlines",
      title: "Milestones and deadlines",
      category: "Schedules",
      icon: Clock,
      description: "Locate contractual deadlines, submission dates, and schedule commitments.",
      prompt: "Extract all dates, operational deadlines, milestones, and schedule commitments found in this document."
    },
    {
      id: "extract-contacts",
      title: "Contacts and directory",
      category: "Extraction",
      icon: PhoneCall,
      description: "List email addresses, phone numbers, office locations, and named contacts.",
      prompt: "Parse and list all contact details, email addresses, phone numbers, and names mentioned in the document."
    }
  ];

  const filteredWorkflows = workflowItems.filter((w) => {
    const matchesCat = workflowCategory === "All" || w.category === workflowCategory;
    const matchesQ =
      w.title.toLowerCase().includes(workflowSearch.toLowerCase()) ||
      w.description.toLowerCase().includes(workflowSearch.toLowerCase());
    return matchesCat && matchesQ;
  });

  const subTabs: Array<{ id: StudioTab; label: string; icon: React.ElementType }> = [
    { id: "collections", label: "Collections", icon: Layers },
    { id: "summarize", label: "Summarization", icon: AlignLeft },
    { id: "compare", label: "Compare Documents", icon: Scale },
    { id: "workflows", label: "Analysis Workflows", icon: SlidersHorizontal }
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-7xl mx-auto p-5 sm:p-8 space-y-6 font-sans text-ink"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            Collections & Analysis
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Organize documents into collections, generate structured summaries, and compare multiple files side-by-side.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeSubTab === "collections" && (
            <Button variant="secondary" size="md" onClick={() => setShowNewColForm((v) => !v)}>
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>New collection</span>
            </Button>
          )}
          <Button
            size="md"
            onClick={() =>
              onOpenUpload(activeSubTab === "collections" ? activeCollection?.id : undefined)
            }
          >
            <Upload className="w-4 h-4" strokeWidth={1.75} />
            <span>Upload Documents</span>
          </Button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-hairline">
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors shrink-0 ${
                isActive
                  ? "bg-accent-soft text-accent"
                  : "text-ink-secondary hover:text-ink hover:bg-raised"
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. COLLECTIONS TAB */}
      {activeSubTab === "collections" && (
        <div className="space-y-5">
          {showNewColForm && (
            <Card className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-ink">Create new collection</h2>
              <form onSubmit={handleCreateCollection} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Collection name (e.g., Q4 Audits)"
                  className="h-9 px-3 rounded-lg bg-canvas border border-hairline focus:border-accent text-xs text-ink outline-none"
                />
                <input
                  type="text"
                  value={newColDesc}
                  onChange={(e) => setNewColDesc(e.target.value)}
                  placeholder="Short description"
                  className="h-9 px-3 rounded-lg bg-canvas border border-hairline focus:border-accent text-xs text-ink outline-none"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={newColColor}
                    onChange={(e) => setNewColColor(e.target.value as Collection["color"])}
                    aria-label="Collection color"
                    className="h-9 px-2.5 rounded-lg bg-canvas border border-hairline text-xs text-ink outline-none"
                  >
                    <option value="blue">Blue</option>
                    <option value="emerald">Emerald</option>
                    <option value="amber">Amber</option>
                    <option value="slate">Slate</option>
                  </select>
                  <Button type="submit" size="sm" className="flex-1">
                    Create
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Collections List */}
            <div className="space-y-2.5">
              {collections.map((col) => {
                const count = documents.filter((d) => docCollections[d.id] === col.id).length;
                const isActive = activeCollection?.id === col.id;
                const dotColorMap: Record<Collection["color"], string> = {
                  blue: "bg-accent",
                  emerald: "bg-[var(--positive)]",
                  amber: "bg-[var(--warning)]",
                  slate: "bg-ink-muted"
                };

                return (
                  <Card
                    key={col.id}
                    interactive
                    onClick={() => setSelectedColId(col.id)}
                    className={`p-4 space-y-2 ${
                      isActive ? "border-accent ring-1 ring-accent/20" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColorMap[col.color]}`} />
                        <h3 className="text-sm font-semibold text-ink truncate">{col.name}</h3>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-mono text-ink-muted bg-raised px-1.5 py-0.5 rounded tabular-nums">
                          {count}
                        </span>
                        {collections.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setColToDelete(col);
                            }}
                            aria-label={`Delete ${col.name}`}
                            className="p-1 text-ink-muted hover:text-[var(--danger)] rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-ink-secondary leading-relaxed">{col.description}</p>
                  </Card>
                );
              })}
            </div>

            {/* Active Collection Documents */}
            <div className="lg:col-span-2">
              {activeCollection ? (
                <Card className="overflow-hidden">
                  <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-ink">{activeCollection.name}</h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {docsInActiveCollection.length}{" "}
                        {docsInActiveCollection.length === 1 ? "document" : "documents"} assigned
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {docsInActiveCollection.length > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            onSelectPrompt(
                              `Summarize the key insights across the "${activeCollection.name}" collection.`,
                              docsInActiveCollection.map((d) => d.id)
                            )
                          }
                        >
                          <span>Query collection</span>
                          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => onOpenUpload(activeCollection.id)}
                      >
                        <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Upload here</span>
                      </Button>
                    </div>
                  </div>

                  {docsInActiveCollection.length === 0 ? (
                    <div className="p-8">
                      <EmptyStateBlock
                        icon={Layers}
                        title={`No documents in ${activeCollection.name}`}
                        description="Upload a new document directly into this collection or assign existing files from My Documents."
                        actionLabel="Upload to collection"
                        onAction={() => onOpenUpload(activeCollection.id)}
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-hairline">
                      {docsInActiveCollection.map((doc) => (
                        <div
                          key={doc.id}
                          onClick={() => onSelectDoc(doc.id)}
                          className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-raised/40 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileTypeBadge fileType={doc.file_type} />
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-ink truncate">
                                {doc.display_name}
                              </div>
                              <div className="text-[11px] font-mono text-ink-muted tabular-nums">
                                {doc.page_count ? `${doc.page_count} pages · ` : ""}
                                {new Date(doc.created_at).toLocaleDateString()}
                              </div>
                            </div>
                          </div>
                          <StatusBadge status={doc.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              ) : (
                <EmptyStateBlock
                  icon={Layers}
                  title="No collections yet"
                  description="Create a collection to group related reports, contracts, or research files."
                  actionLabel="Create collection"
                  onAction={() => setShowNewColForm(true)}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. SUMMARIZATION INTERFACE */}
      {activeSubTab === "summarize" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="p-5 space-y-4 h-fit">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Summarization studio</h2>
              <p className="text-xs text-ink-muted">
                Select a document and format to generate a citation-grounded report
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink block">Source scope</label>
                <select
                  value={summaryDocId}
                  onChange={(e) => setSummaryDocId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-canvas border border-hairline text-xs text-ink outline-none focus:border-accent"
                >
                  <option value="all">All ready documents ({readyDocs.length})</option>
                  {readyDocs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.display_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink block">Summary style</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { id: "Executive", desc: "Core findings & strategic overview" },
                      { id: "Bullet", desc: "Scannable bullet-point breakdown" },
                      { id: "Academic", desc: "Methodology, data & conclusions" },
                      { id: "Business", desc: "Metrics, risk & operational impact" },
                      { id: "One-line", desc: "Single concise thesis statement" }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSummaryStyle(opt.id)}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        summaryStyle === opt.id
                          ? "bg-accent-soft border-accent/30 text-ink"
                          : "bg-canvas border-hairline text-ink-secondary hover:text-ink"
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.id}</div>
                      <div className="text-[11px] text-ink-muted">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <Button
                onClick={handleRunSummarization}
                disabled={readyDocs.length === 0 || summarizing}
                isLoading={summarizing}
                className="w-full justify-center"
              >
                <span>Generate summary</span>
              </Button>
            </div>
          </Card>

          <div className="lg:col-span-2">
            {readyDocs.length === 0 ? (
              <EmptyStateBlock
                icon={AlignLeft}
                title="No ready documents to summarize"
                description="Upload a PDF, DOCX, or TXT file first to generate structured summaries."
                actionLabel="Upload Documents"
                onAction={() => onOpenUpload()}
              />
            ) : summaryResult ? (
              <Card className="p-5 space-y-4">
                <RAGSummaryReport
                  summaryData={{
                    summary: summaryResult.content,
                    summary_type: summaryStyle,
                    key_takeaways: summaryResult.sources?.map(
                      (s) =>
                        `Page ${s.page_number ?? 1}: "${s.supporting_excerpt.slice(0, 140)}..."`
                    )
                  }}
                  docTitle={
                    summaryDocId === "all"
                      ? "Workspace Summary"
                      : readyDocs.find((d) => d.id === Number(summaryDocId))?.display_name ||
                        "Document Summary"
                  }
                />
              </Card>
            ) : (
              <Card className="p-10 text-center space-y-3">
                <div className="w-10 h-10 rounded-lg bg-raised border border-hairline text-ink-muted flex items-center justify-center mx-auto">
                  <AlignLeft className="w-5 h-5" strokeWidth={1.5} />
                </div>
                <div className="space-y-1 max-w-sm mx-auto">
                  <h3 className="text-sm font-semibold text-ink">Ready to summarize</h3>
                  <p className="text-xs text-ink-secondary">
                    Choose a document and summary style on the left, then click Generate summary to synthesize grounded takeaways.
                  </p>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* 3. MULTI-DOCUMENT COMPARISON */}
      {activeSubTab === "compare" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="p-5 space-y-4 h-fit">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Select documents to compare</h2>
              <p className="text-xs text-ink-muted">
                Choose 2 or more ready documents ({compareDocIds.length} selected)
              </p>
            </div>

            {readyDocs.length < 2 ? (
              <p className="text-xs text-ink-muted py-4">
                At least 2 indexed documents are required for cross-document comparison.
              </p>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {readyDocs.map((doc) => {
                  const selected = compareDocIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                        selected
                          ? "bg-accent-soft border-accent/30 text-ink"
                          : "bg-canvas border-hairline hover:bg-raised/60 text-ink-secondary"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => handleToggleCompareDoc(doc.id)}
                        className="rounded border-hairline text-accent focus:ring-accent"
                      />
                      <FileTypeBadge fileType={doc.file_type} />
                      <span className="text-xs font-medium truncate flex-1">{doc.display_name}</span>
                      {selected && <CheckCircle2 className="w-3.5 h-3.5 text-accent shrink-0" />}
                    </label>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink block">
                Comparison focus (optional)
              </label>
              <input
                type="text"
                value={compareFocus}
                onChange={(e) => setCompareFocus(e.target.value)}
                placeholder="e.g., SLA timelines, pricing, risks..."
                className="w-full h-9 px-3 rounded-lg bg-canvas border border-hairline focus:border-accent text-xs text-ink outline-none"
              />
            </div>

            <Button
              onClick={handleRunComparison}
              disabled={compareDocIds.length < 2 || comparing}
              isLoading={comparing}
              className="w-full justify-center"
            >
              <Scale className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Compare {compareDocIds.length} documents</span>
            </Button>
          </Card>

          <div className="lg:col-span-2">
            {compareResult ? (
              <Card className="p-5 space-y-4">
                <div className="pb-3 border-b border-hairline flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-accent">
                      Cross-document comparison
                    </div>
                    <h3 className="text-sm font-semibold text-ink mt-0.5">
                      Contrasting {compareDocIds.length} selected documents
                    </h3>
                  </div>
                </div>

                <div className="text-[13px] text-ink leading-relaxed whitespace-pre-wrap">
                  {compareResult.content}
                </div>

                {compareResult.sources && compareResult.sources.length > 0 && (
                  <div className="pt-3 border-t border-hairline space-y-2">
                    <div className="text-xs font-semibold text-ink-secondary">
                      Referenced passages ({compareResult.sources.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {compareResult.sources.map((src, i) => {
                        const docObj = documents.find((d) => d.id === src.document_id);
                        return (
                          <div
                            key={src.id || i}
                            className="p-3 rounded-lg bg-canvas border border-hairline space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-ink truncate">
                                {docObj?.display_name || `Doc #${src.document_id}`}
                              </span>
                              <span className="font-mono text-[11px] text-accent shrink-0">
                                p. {src.page_number ?? 1}
                              </span>
                            </div>
                            <p className="text-ink-secondary line-clamp-3 leading-relaxed">
                              "{src.supporting_excerpt}"
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </Card>
            ) : (
              <Card className="p-10 text-center space-y-3">
                <div className="w-10 h-10 rounded-lg bg-raised border border-hairline text-ink-muted flex items-center justify-center mx-auto">
                  <Scale className="w-5 h-5" strokeWidth={1.5} />
                </div>
                <div className="space-y-1 max-w-sm mx-auto">
                  <h3 className="text-sm font-semibold text-ink">Multi-document comparison</h3>
                  <p className="text-xs text-ink-secondary">
                    Select at least two documents on the left to identify overlaps, discrepancies, and key differences with verified citations.
                  </p>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* 4. ANALYSIS WORKFLOWS TAB */}
      {activeSubTab === "workflows" && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {["All", "Executive", "Tasks", "Extraction", "Analysis", "Schedules"].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setWorkflowCategory(cat)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors shrink-0 ${
                    workflowCategory === cat
                      ? "bg-accent text-accent-fg"
                      : "bg-surface text-ink-secondary hover:text-ink border border-hairline"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                strokeWidth={1.5}
              />
              <input
                type="text"
                placeholder="Search workflows..."
                value={workflowSearch}
                onChange={(e) => setWorkflowSearch(e.target.value)}
                className="w-full h-9 bg-surface border border-hairline focus:border-accent text-xs rounded-lg pl-9 pr-3 text-ink placeholder-ink-muted outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredWorkflows.map((w) => {
              const Icon = w.icon;
              return (
                <Card
                  key={w.id}
                  interactive
                  onClick={() => onSelectPrompt(w.prompt)}
                  className="p-5 flex flex-col justify-between gap-4 group"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="w-8 h-8 rounded-lg bg-accent-soft border border-accent/20 text-accent flex items-center justify-center">
                        <Icon className="w-4 h-4" strokeWidth={1.75} />
                      </div>
                      <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-canvas border border-hairline text-ink-muted">
                        {w.category}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-ink">{w.title}</h3>
                      <p className="text-xs text-ink-secondary leading-relaxed">{w.description}</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-hairline flex items-center justify-between text-xs">
                    <span className="text-ink-muted">Runs in AI Assistant</span>
                    <span className="font-medium text-accent inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                      <span>Launch</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!colToDelete}
        title="Delete collection"
        description={`Remove "${colToDelete?.name}"? Documents inside will remain in My Documents as Unassigned.`}
        confirmLabel="Remove collection"
        onConfirm={handleConfirmDeleteCollection}
        onCancel={() => setColToDelete(null)}
      />
    </motion.div>
  );
};
