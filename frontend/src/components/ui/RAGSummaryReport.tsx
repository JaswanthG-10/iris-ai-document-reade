import React from "react";
import { Bookmark, Download, BookOpen, Lightbulb } from "lucide-react";
import { Button } from "./DesignSystem";

export interface SummaryResponseData {
  summary: string;
  key_takeaways?: string[];
  summary_type?: string;
}

interface RAGSummaryReportProps {
  summaryData: SummaryResponseData;
  docTitle?: string;
  onPinFinding?: (title: string, content: string, citationLabel?: string) => void;
}

export const RAGSummaryReport: React.FC<RAGSummaryReportProps> = ({
  summaryData,
  docTitle = "Document Summary",
  onPinFinding
}) => {
  const handlePin = (title: string, content: string, label?: string) => {
    if (onPinFinding) {
      onPinFinding(title, content, label);
    }
  };

  const handleExport = () => {
    const text = `# ${docTitle}\n\n${summaryData.summary}`;
    const blob = new Blob([text], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${docTitle.replace(/\s+/g, "_")}_Summary.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-canvas border border-hairline rounded-lg p-4 space-y-4 text-ink font-sans">
      {/* Report Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-hairline">
        <div className="space-y-0.5 min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-accent">
            {summaryData.summary_type || "Structured"} synthesis
          </div>
          <h3 className="text-sm font-semibold text-ink tracking-tight truncate">
            {docTitle}
          </h3>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={handleExport}
          className="shrink-0 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Export .md</span>
        </Button>
      </div>

      {/* Document Summary Body */}
      <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2">
        <h4 className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
          <span>Synthesis</span>
        </h4>
        <div className="text-[13px] text-ink leading-relaxed whitespace-pre-wrap break-words">
          {summaryData.summary}
        </div>
      </div>

      {/* Key Takeaways */}
      {summaryData.key_takeaways && summaryData.key_takeaways.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
            <span>Verification notes</span>
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {summaryData.key_takeaways.map((takeaway: string, idx: number) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-surface border border-hairline space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-accent font-medium tabular-nums">
                    Note {idx + 1}
                  </span>
                  {onPinFinding && (
                    <button
                      type="button"
                      onClick={() => handlePin(`Takeaway ${idx + 1}`, takeaway, `[Doc-${idx}]`)}
                      className="text-ink-muted hover:text-ink transition-colors p-1 rounded"
                      title="Pin finding"
                      aria-label="Pin finding"
                    >
                      <Bookmark className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">{takeaway}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
export default RAGSummaryReport;
