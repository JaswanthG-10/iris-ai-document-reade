import React, { useState } from "react";
import { FileText, Download, Trash2, X, Share2, Layers, BookOpen } from "lucide-react";
import { Button } from "./DesignSystem";

export interface PinnedReportItem {
  id: string;
  title: string;
  content: string;
  docTitle?: string;
  pageNumber?: number | string;
  citationLabel?: string;
}

interface ReportCompilerModalProps {
  isOpen: boolean;
  onClose: () => void;
  pinnedItems: PinnedReportItem[];
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
}

export const ReportCompilerModal: React.FC<ReportCompilerModalProps> = ({
  isOpen,
  onClose,
  pinnedItems,
  onRemoveItem,
  onClearAll
}) => {
  const [reportTitle, setReportTitle] = useState("Iris AI Executive Briefing");
  const [downloading, setDownloading] = useState(false);

  if (!isOpen) return null;

  const handleExport = (format: "markdown" | "pdf") => {
    setDownloading(true);

    let docText = `# ${reportTitle}\n\n`;
    docText += `Compiled on ${new Date().toLocaleDateString()}\n\n---\n\n`;

    pinnedItems.forEach((item, idx) => {
      docText += `## ${idx + 1}. ${item.title}\n\n`;
      docText += `${item.content}\n\n`;
      docText += `> Source: ${item.docTitle || "Document"} (p. ${item.pageNumber || 1}) — ${item.citationLabel || `[Doc-${idx}]`}\n\n---\n\n`;
    });

    if (format === "markdown") {
      const blob = new Blob([docText], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${reportTitle.replace(/\s+/g, "_")}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const win = window.open("", "_blank");
      if (win) {
        win.document.write(`
          <html>
            <head>
              <title>${reportTitle}</title>
              <style>
                body { font-family: system-ui, sans-serif; padding: 40px; color: #1c1917; line-height: 1.6; }
                h1 { color: #1c1917; border-bottom: 1px solid #e7e5e4; padding-bottom: 10px; }
                h2 { color: #292524; margin-top: 24px; }
                blockquote { background: #f7f5f0; border-left: 3px solid #4338ca; padding: 12px; font-size: 13px; color: #57534e; }
                hr { border: none; border-top: 1px solid #e7e5e4; margin: 20px 0; }
              </style>
            </head>
            <body>
              ${docText.replace(/\n/g, "<br/>")}
            </body>
          </html>
        `);
        win.document.close();
        win.print();
      }
    }

    setTimeout(() => {
      setDownloading(false);
    }, 400);
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4 font-sans text-ink"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-hairline rounded-2xl p-6 max-w-3xl w-full shadow-[var(--shadow-popover)] space-y-5 flex flex-col max-h-[90vh]"
      >
        <div className="flex items-start justify-between border-b border-hairline pb-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-raised border border-hairline flex items-center justify-center text-ink-secondary shrink-0">
              <FileText className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div>
              <h2 className="text-base font-medium text-ink">Report compiler</h2>
              <p className="text-xs text-ink-muted tabular-nums">
                {pinnedItems.length} pinned findings ready for export
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close report compiler"
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-raised border border-hairline text-ink-muted hover:text-ink transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-ink block">
            Document title
          </label>
          <input
            type="text"
            value={reportTitle}
            onChange={(e) => setReportTitle(e.target.value)}
            className="w-full h-10 bg-canvas border border-hairline focus:border-accent rounded-lg px-3.5 text-sm text-ink outline-none transition-colors"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {pinnedItems.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-hairline rounded-xl space-y-2 text-ink-muted">
              <Layers className="w-6 h-6 mx-auto text-ink-muted" strokeWidth={1.5} />
              <p className="text-sm font-medium text-ink">No pinned findings yet</p>
              <p className="text-xs max-w-xs mx-auto">
                Pin takeaways from document summaries or chat responses to compile them here
              </p>
            </div>
          ) : (
            pinnedItems.map((item, idx) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-canvas border border-hairline space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-accent-ink tabular-nums">
                    {idx + 1}. {item.title}
                  </span>
                  <button
                    onClick={() => onRemoveItem(item.id)}
                    aria-label="Remove item"
                    className="p-1 rounded text-ink-muted hover:text-[var(--danger)] transition-colors"
                    title="Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>

                <p className="text-xs text-ink-secondary line-clamp-3 leading-relaxed">
                  {item.content}
                </p>

                <div className="pt-2 border-t border-hairline flex items-center justify-between text-[11px] text-ink-muted font-mono">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="w-3 h-3" strokeWidth={1.5} />
                    {item.docTitle || "Document"} · p. {item.pageNumber || 1}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent-ink border border-accent/20">
                    {item.citationLabel || `[Doc-${idx}]`}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="pt-4 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearAll}
            disabled={pinnedItems.length === 0}
          >
            Clear all
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExport("markdown")}
              disabled={pinnedItems.length === 0 || downloading}
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Export markdown</span>
            </Button>

            <Button
              size="sm"
              onClick={() => handleExport("pdf")}
              disabled={pinnedItems.length === 0 || downloading}
            >
              <Share2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Print PDF</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
