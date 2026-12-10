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
  Moon
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { Button } from "../components/ui/DesignSystem";

export const SettingsPage: React.FC = () => {
  const { theme, setTheme } = useTheme();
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

  useEffect(() => {
    const sizeMap: Record<string, string> = {
      Small: "14px",
      Medium: "15px",
      Large: "16px"
    };
    document.documentElement.style.fontSize = sizeMap[fontSize] || "15px";
  }, [fontSize]);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const tabs = [
    { id: "ai", label: "Model & synthesis", icon: Bot },
    { id: "documents", label: "Document ingestion", icon: FileText },
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "chat", label: "Chat console", icon: MessageSquare },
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
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs text-ink-muted">{description}</p>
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
    <div className="max-w-5xl mx-auto p-6 font-sans text-ink space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-hairline">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-ink-secondary">
            Configure model defaults, ingestion behavior, appearance, and workspace data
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
        <div className="space-y-1 bg-surface border border-hairline rounded-xl p-2 h-fit">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-sm transition-colors duration-150 ${
                  isActive
                    ? "bg-raised text-ink font-medium border border-hairline"
                    : "text-ink-secondary hover:text-ink hover:bg-raised/50 border border-transparent"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? "text-accent-ink" : "text-ink-muted"}`}
                  strokeWidth={1.5}
                />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content Panel */}
        <div className="md:col-span-3 bg-surface border border-hairline rounded-xl p-6 space-y-6">
          {activeTab === "ai" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Model and synthesis</h2>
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
                    className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-sm text-ink outline-none focus:border-accent"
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
                      className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-sm text-ink outline-none focus:border-accent"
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
                      className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-sm text-ink outline-none focus:border-accent"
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
                    className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-sm text-ink outline-none focus:border-accent"
                  >
                    <option value="Executive">Executive summary (overview and takeaways)</option>
                    <option value="Bullet">Structured bullet points</option>
                    <option value="Academic">Academic abstract and methodology</option>
                    <option value="Business">Business and risk briefing</option>
                  </select>
                </div>

                <ToggleRow
                  title="Stream responses"
                  description="Display generated text progressively as tokens arrive"
                  checked={streaming}
                  onChange={setStreaming}
                />
              </div>
            </div>
          )}

          {activeTab === "documents" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Document ingestion</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Configure text extraction, OCR, and automatic indexing defaults
                </p>
              </div>

              <div className="space-y-3">
                <ToggleRow
                  title="Optical character recognition (OCR)"
                  description="Extract text from scanned PDFs and image uploads"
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
                  title="Automatic summary generation"
                  description="Prepare an overview summary when opening a newly ready file"
                  checked={autoSummarize}
                  onChange={setAutoSummarize}
                />
              </div>
            </div>
          )}

          {activeTab === "appearance" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Appearance</h2>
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
                      onClick={() => setTheme("dark")}
                      className={`p-3 rounded-lg border flex items-center gap-2.5 text-sm font-medium transition-colors ${
                        theme === "dark"
                          ? "bg-raised border-accent text-ink"
                          : "bg-canvas border-hairline text-ink-secondary hover:text-ink"
                      }`}
                    >
                      <Moon className="w-4 h-4" strokeWidth={1.5} />
                      <span>Ink dark</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme("light")}
                      className={`p-3 rounded-lg border flex items-center gap-2.5 text-sm font-medium transition-colors ${
                        theme === "light"
                          ? "bg-raised border-accent text-ink"
                          : "bg-canvas border-hairline text-ink-secondary hover:text-ink"
                      }`}
                    >
                      <Sun className="w-4 h-4" strokeWidth={1.5} />
                      <span>Paper light</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink block">Interface font size</label>
                  <select
                    value={fontSize}
                    onChange={(e) => setFontSize(e.target.value)}
                    className="w-full h-10 bg-canvas border border-hairline rounded-lg px-3 text-sm text-ink outline-none focus:border-accent"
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
                <h2 className="text-base font-medium text-ink">Chat console</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Manage inline citations, formatting, and scroll behavior
                </p>
              </div>

              <div className="space-y-3">
                <ToggleRow
                  title="Inline citation tags"
                  description="Show clickable [Doc-N] references inside answers"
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
                  description="Render summary blocks and key takeaways in structured cards"
                  checked={markdownRendering}
                  onChange={setMarkdownRendering}
                />
              </div>
            </div>
          )}

          {activeTab === "notifications" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Notifications</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Control indexing alerts and upload status notices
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
                  description="Surface alerts when a PDF contains image-only pages"
                  checked={processingAlerts}
                  onChange={setProcessingAlerts}
                />
              </div>
            </div>
          )}

          {activeTab === "privacy" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Privacy and data</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Export workspace records or clear conversation history
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-lg bg-canvas border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-ink">Export workspace data</p>
                    <p className="text-xs text-ink-muted">
                      Download document metadata and conversation threads as JSON
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => alert("Exporting workspace data JSON bundle.")}
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Export JSON</span>
                  </Button>
                </div>

                <div className="p-4 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--danger)]">Clear chat conversations</p>
                    <p className="text-xs text-ink-secondary">
                      Remove past Q&A threads while keeping uploaded documents intact
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => alert("Chat threads cleared.")}
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Clear threads</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
export default SettingsPage;
