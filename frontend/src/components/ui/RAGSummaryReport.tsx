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
    <div className="bg-surface border border-hairline rounded-xl p-5 space-y-5 text-ink font-sans">
      {/* Report Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-hairline">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-medium text-accent-ink">
            {summaryData.summary_type || "Structured"} synthesis
          </div>
          <h2 className="text-base font-medium text-ink tracking-tight truncate">
            {docTitle}
          </h2>
        </div>

        <Button variant="secondary" size="sm" onClick={handleExport} className="shrink-0 self-start sm:self-auto">
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Export markdown</span>
        </Button>
      </div>

      {/* Document Summary Body */}
      <div className="p-4 rounded-lg bg-canvas border border-hairline space-y-2">
        <h3 className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
          <span>Summary</span>
        </h3>
        <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
          {summaryData.summary}
        </div>
      </div>

      {/* Key Takeaways */}
      {summaryData.key_takeaways && summaryData.key_takeaways.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
            <span>Key takeaways</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {summaryData.key_takeaways.map((takeaway: string, idx: number) => (
              <div
                key={idx}
                className="p-3.5 rounded-lg bg-canvas border border-hairline space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-accent-ink font-medium tabular-nums">
                    Takeaway {idx + 1}
                  </span>
                  {onPinFinding && (
                    <button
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
