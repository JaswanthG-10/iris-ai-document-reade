import React, { useState, useEffect } from "react";
import {
  Bot,
  FileText,
  Palette,
  MessageSquare,
  Bell,
  ShieldCheck,
  Check,
  Download,
  RotateCcw,
  Sun,
  Moon,
  Activity,
  RefreshCw
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { docApi, chatApi, healthApi } from "../services/api";
import type { HealthStatus } from "../types";
import { Button, Card } from "../components/ui/DesignSystem";
import { ConfirmModal } from "../components/ui/ConfirmModal";

export const SettingsPage: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<
    "ai" | "documents" | "appearance" | "chat" | "notifications" | "privacy"
  >("ai");
  const [saved, setSaved] = useState(false);

  // AI State
  const [aiModel, setAiModel] = useState("gemini-2.0-flash");
  const [responseLength, setResponseLength] = useState("balanced");
  const [creativityLevel, setCreativityLevel] = useState("precise");
  const [streaming, setStreaming] = useState(true);
  const [defaultSummaryStyle, setDefaultSummaryStyle] = useState("Executive");

  // Documents State
  const [ocrEnabled, setOcrEnabled] = useState(true);
  const [autoProcessing, setAutoProcessing] = useState(true);
  const [autoSummarize, setAutoSummarize] = useState(true);

  // Appearance State
  const [fontSize, setFontSize] = useState("Medium");
  const [animationsToggle, setAnimationsToggle] = useState(true);

  // Chat State
  const [autoScroll, setAutoScroll] = useState(true);
  const [markdownRendering, setMarkdownRendering] = useState(true);
  const [showCitations, setShowCitations] = useState(true);

  // Notifications State
  const [uploadAlerts, setUploadAlerts] = useState(true);
  const [processingAlerts, setProcessingAlerts] = useState(true);

  // Privacy & Health actions
  const [exporting, setExporting] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearingThreads, setClearingThreads] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const loadHealth = async () => {
    setLoadingHealth(true);
    setHealthError(null);
    try {
      const res = await healthApi.check();
      setHealth(res);
    } catch (err: any) {
      setHealthError(err?.message || "Failed to reach health endpoint.");
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  useEffect(() => {
    const savedPrefs = localStorage.getItem("iris_settings");
    if (savedPrefs) {
      try {
        const parsed = JSON.parse(savedPrefs);
        if (parsed.aiModel) setAiModel(parsed.aiModel);
        if (parsed.responseLength) setResponseLength(parsed.responseLength);
        if (parsed.creativityLevel) setCreativityLevel(parsed.creativityLevel);
        if (typeof parsed.streaming === "boolean") setStreaming(parsed.streaming);
        if (parsed.defaultSummaryStyle) setDefaultSummaryStyle(parsed.defaultSummaryStyle);
        if (typeof parsed.ocrEnabled === "boolean") setOcrEnabled(parsed.ocrEnabled);
        if (typeof parsed.autoProcessing === "boolean") setAutoProcessing(parsed.autoProcessing);
        if (typeof parsed.autoSummarize === "boolean") setAutoSummarize(parsed.autoSummarize);
        if (parsed.fontSize) setFontSize(parsed.fontSize);
        if (typeof parsed.animationsToggle === "boolean") setAnimationsToggle(parsed.animationsToggle);
        if (typeof parsed.autoScroll === "boolean") setAutoScroll(parsed.autoScroll);
        if (typeof parsed.markdownRendering === "boolean") setMarkdownRendering(parsed.markdownRendering);
        if (typeof parsed.showCitations === "boolean") setShowCitations(parsed.showCitations);
        if (typeof parsed.uploadAlerts === "boolean") setUploadAlerts(parsed.uploadAlerts);
        if (typeof parsed.processingAlerts === "boolean") setProcessingAlerts(parsed.processingAlerts);
      } catch {
        // Ignore malformed saved settings
      }
    }
  }, []);

  useEffect(() => {
    const sizeMap: Record<string, string> = {
      Small: "14px",
      Medium: "15px",
      Large: "16px"
    };
    document.documentElement.style.fontSize = sizeMap[fontSize] || "15px";
  }, [fontSize]);

  const handleSave = () => {
    localStorage.setItem(
      "iris_settings",
      JSON.stringify({
        aiModel,
        responseLength,
        creativityLevel,
        streaming,
        defaultSummaryStyle,
        ocrEnabled,
        autoProcessing,
        autoSummarize,
        fontSize,
        animationsToggle,
        autoScroll,
        markdownRendering,
        showCitations,
        uploadAlerts,
        processingAlerts
      })
    );
    setSaved(true);
    toast({ variant: "success", title: "Settings saved" });
    setTimeout(() => setSaved(false), 2000);
  };

  const handleExportWorkspace = async () => {
    setExporting(true);
    try {
      const [docs, convs] = await Promise.all([docApi.list(), chatApi.listConversations()]);
      const threadsWithMessages = await Promise.all(
        convs.map(async (c) => ({
          ...c,
          messages: await chatApi.listMessages(c.id).catch(() => [])
        }))
      );
      const payload = {
        exportedAt: new Date().toISOString(),
        documents: docs,
        conversations: threadsWithMessages
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `iris-workspace-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ variant: "success", title: "Workspace exported", description: `${docs.length} documents, ${convs.length} conversations` });
    } catch (err: any) {
      toast({ variant: "error", title: "Export failed", description: err?.message || "Try again later." });
    } finally {
      setExporting(false);
    }
  };

  const handleReconcileVectors = async () => {
    setReconciling(true);
    try {
      const res = await docApi.reconcileVectors();
      toast({
        variant: "success",
        title: "Vector index reconciled",
        description: `Scanned ${res.scanned_vectors} vectors; removed ${res.orphans_removed} orphan(s).`
      });
      loadHealth();
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Reconciliation failed",
        description: err?.message || "Could not reconcile vector index."
      });
    } finally {
      setReconciling(false);
    }
  };

  const handleClearConversations = async () => {
    setClearingThreads(true);
    try {
      const convs = await chatApi.listConversations();
      await Promise.all(convs.map((c) => chatApi.deleteConversation(c.id)));
      toast({
        variant: "info",
        title: "Conversation history cleared",
        description: `Removed ${convs.length} conversation threads.`
      });
      setClearConfirmOpen(false);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Failed to clear threads",
        description: err?.message || "Please try again."
      });
    } finally {
      setClearingThreads(false);
    }
  };

  const tabs = [
    { id: "ai", label: "Model & synthesis", icon: Bot },
    { id: "documents", label: "Document ingestion", icon: FileText },
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "chat", label: "AI Assistant", icon: MessageSquare },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "privacy", label: "Privacy & data", icon: ShieldCheck }
  ] as const;

  const ToggleRow: React.FC<{
    title: string;
    description: string;
    checked: boolean;
    onChange: (val: boolean) => void;
  }> = ({ title, description, checked, onChange }) => (
    <label className="flex items-center justify-between gap-4 p-3.5 rounded-lg bg-canvas border border-hairline cursor-pointer hover:border-[var(--border-strong)] transition-colors">
      <div>
        <p className="text-[13px] font-medium text-ink">{title}</p>
        <p className="text-xs text-ink-muted mt-0.5">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded border-hairline text-accent focus:ring-accent bg-surface cursor-pointer shrink-0"
      />
    </label>
  );

  return (
    <div className="max-w-5xl mx-auto p-5 sm:p-8 font-sans text-ink space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            Settings
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Configure model defaults, ingestion behavior, appearance, and workspace data.
          </p>
        </div>

        <Button onClick={handleSave} size="md" className="self-start sm:self-auto">
          {saved && <Check className="w-4 h-4" strokeWidth={1.75} />}
          <span>{saved ? "Saved" : "Save changes"}</span>
        </Button>
      </div>

      {/* Main Settings Layout */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Settings Navigation */}
        <Card className="p-2 space-y-0.5 h-fit">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-[13px] transition-colors duration-150 ${
                  isActive
                    ? "bg-accent-soft text-accent font-medium"
                    : "text-ink-secondary hover:text-ink hover:bg-raised"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? "text-accent" : "text-ink-muted"}`}
                  strokeWidth={1.5}
                />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </Card>

        {/* Tab Content Panel */}
        <Card className="md:col-span-3 p-6 space-y-6">
          {activeTab === "ai" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-ink">Model and synthesis</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Select default language model and response behavior
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink block">Model</label>
                  <select
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-[13px] text-ink outline-none focus:border-accent"
                  >
                    <option value="gemini-2.0-flash">Google Gemini 2.0 Flash</option>
                    <option value="gemini-2.0-pro">Google Gemini 2.0 Pro</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-ink block">Response length</label>
                    <select
                      value={responseLength}
                      onChange={(e) => setResponseLength(e.target.value)}
                      className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-[13px] text-ink outline-none focus:border-accent"
                    >
                      <option value="concise">Concise and direct</option>
                      <option value="balanced">Balanced overview</option>
                      <option value="detailed">Detailed and comprehensive</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-ink block">Grounding strictness</label>
                    <select
                      value={creativityLevel}
                      onChange={(e) => setCreativityLevel(e.target.value)}
                      className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-[13px] text-ink outline-none focus:border-accent"
                    >
                      <option value="precise">Strictly source-grounded</option>
                      <option value="balanced">Balanced synthesis</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink block">Default summary format</label>
                  <select
                    value={defaultSummaryStyle}
                    onChange={(e) => setDefaultSummaryStyle(e.target.value)}
                    className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-[13px] text-ink outline-none focus:border-accent"
                  >
                    <option value="Executive">Executive summary (overview and takeaways)</option>
                    <option value="Bullet">Structured bullet points</option>
                    <option value="Academic">Academic abstract and methodology</option>
                    <option value="Business">Business and risk briefing</option>
                  </select>
                </div>

                <ToggleRow
                  title="Progressive response presentation"
                  description="Display staged retrieval steps while grounded synthesis runs"
                  checked={streaming}
                  onChange={setStreaming}
                />
              </div>
            </div>
          )}

          {activeTab === "documents" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-ink">Document ingestion</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Configure text extraction, OCR, and automatic indexing defaults
                </p>
              </div>

              <div className="space-y-3">
                <ToggleRow
                  title="Optical character recognition (OCR)"
                  description="Extract text from scanned PDFs automatically during ingestion"
                  checked={ocrEnabled}
                  onChange={setOcrEnabled}
                />
                <ToggleRow
                  title="Automatic indexing on upload"
                  description="Chunk and embed documents immediately after upload completes"
                  checked={autoProcessing}
                  onChange={setAutoProcessing}
                />
                <ToggleRow
                  title="Automatic summary readiness"
                  description="Enable one-click executive summaries as soon as indexing finishes"
                  checked={autoSummarize}
                  onChange={setAutoSummarize}
                />
              </div>
            </div>
          )}

          {activeTab === "appearance" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-ink">Appearance</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Choose color theme, base text scale, and interface motion
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-ink block">Theme</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setTheme("light")}
                      className={`p-3 rounded-lg border flex items-center gap-2.5 text-[13px] font-medium transition-colors ${
                        theme === "light"
                          ? "bg-accent-soft border-accent text-accent"
                          : "bg-canvas border-hairline text-ink-secondary hover:text-ink"
                      }`}
                    >
                      <Sun className="w-4 h-4" strokeWidth={1.5} />
                      <span>Editorial Light</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme("dark")}
                      className={`p-3 rounded-lg border flex items-center gap-2.5 text-[13px] font-medium transition-colors ${
                        theme === "dark"
                          ? "bg-accent-soft border-accent text-accent"
                          : "bg-canvas border-hairline text-ink-secondary hover:text-ink"
                      }`}
                    >
                      <Moon className="w-4 h-4" strokeWidth={1.5} />
                      <span>Slate Dark</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink block">Interface font size</label>
                  <select
                    value={fontSize}
                    onChange={(e) => setFontSize(e.target.value)}
                    className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-[13px] text-ink outline-none focus:border-accent"
                  >
                    <option value="Small">Small (14px)</option>
                    <option value="Medium">Default (15px)</option>
                    <option value="Large">Large (16px)</option>
                  </select>
                </div>

                <ToggleRow
                  title="Interface transitions"
                  description="Use subtle easing on view switches and panels"
                  checked={animationsToggle}
                  onChange={setAnimationsToggle}
                />
              </div>
            </div>
          )}

          {activeTab === "chat" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-ink">AI Assistant</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Manage inline citations, formatting, and scroll behavior
                </p>
              </div>

              <div className="space-y-3">
                <ToggleRow
                  title="Inline citation tags"
                  description="Show interactive [Doc-N] references inside answers"
                  checked={showCitations}
                  onChange={setShowCitations}
                />
                <ToggleRow
                  title="Auto-scroll thread"
                  description="Scroll to the newest response automatically"
                  checked={autoScroll}
                  onChange={setAutoScroll}
                />
                <ToggleRow
                  title="Structured report formatting"
                  description="Render summary blocks and key takeaways in structured report cards"
                  checked={markdownRendering}
                  onChange={setMarkdownRendering}
                />
              </div>
            </div>
          )}

          {activeTab === "notifications" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-ink">Notifications</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Control indexing alerts and upload toast notices
                </p>
              </div>

              <div className="space-y-3">
                <ToggleRow
                  title="Upload completion notices"
                  description="Notify when document upload and vector indexing finish"
                  checked={uploadAlerts}
                  onChange={setUploadAlerts}
                />
                <ToggleRow
                  title="Extraction warnings"
                  description="Surface alerts when an upload encounters parsing errors"
                  checked={processingAlerts}
                  onChange={setProcessingAlerts}
                />
              </div>
            </div>
          )}

          {activeTab === "privacy" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-ink">Privacy and data</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Export workspace records or clear conversation history
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-lg bg-canvas border border-hairline space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-accent" strokeWidth={1.5} />
                      <p className="text-[13px] font-medium text-ink">Backend & provider status</p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={loadHealth} isLoading={loadingHealth}>
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Refresh</span>
                    </Button>
                  </div>

                  {healthError ? (
                    <p className="text-xs text-[var(--danger)]">{healthError}</p>
                  ) : health ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded bg-surface border border-hairline flex justify-between">
                        <span className="text-ink-muted">Overall</span>
                        <span className="font-mono font-medium uppercase">{health.status}</span>
                      </div>
                      <div className="p-2.5 rounded bg-surface border border-hairline flex justify-between">
                        <span className="text-ink-muted">Database</span>
                        <span className="font-mono truncate max-w-[160px]">{health.database}</span>
                      </div>
                      <div className="p-2.5 rounded bg-surface border border-hairline flex justify-between">
                        <span className="text-ink-muted">Vector DB</span>
                        <span className="font-mono truncate max-w-[160px]">{health.vector_database}</span>
                      </div>
                      <div className="p-2.5 rounded bg-surface border border-hairline flex justify-between">
                        <span className="text-ink-muted">OCR</span>
                        <span className="font-mono">{health.ocr.available ? `ready (${health.ocr.version || "ok"})` : "unavailable"}</span>
                      </div>
                      <div className="p-2.5 rounded bg-surface border border-hairline flex justify-between sm:col-span-2">
                        <span className="text-ink-muted">Embedding / LLM</span>
                        <span className="font-mono truncate max-w-[260px]">
                          {health.embedding_provider} · {health.generation_provider}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="p-4 rounded-lg bg-canvas border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-ink">Reconcile vector index</p>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Remove orphaned ChromaDB vectors that no longer belong to an active Ready document
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    isLoading={reconciling}
                    onClick={handleReconcileVectors}
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Reconcile</span>
                  </Button>
                </div>

                <div className="p-4 rounded-lg bg-canvas border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-ink">Export workspace data</p>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Download document metadata and full conversation messages as JSON
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    isLoading={exporting}
                    onClick={handleExportWorkspace}
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Export JSON</span>
                  </Button>
                </div>

                <div className="p-4 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-[var(--danger)]">
                      Clear conversation history
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Remove past Q&A threads while keeping uploaded documents intact
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setClearConfirmOpen(true)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Clear threads</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      <ConfirmModal
        isOpen={clearConfirmOpen}
        title="Clear all conversations"
        description="This permanently deletes every chat thread and message in your workspace. Your uploaded documents will remain untouched."
        confirmLabel="Clear all threads"
        isLoading={clearingThreads}
        onConfirm={handleClearConversations}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </div>
  );
};
export default SettingsPage;
