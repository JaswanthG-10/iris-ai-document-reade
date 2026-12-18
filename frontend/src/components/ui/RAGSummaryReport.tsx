import React, { useState } from "react";
import {
  Download,
  BookOpen,
  Lightbulb,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Tag,
  Building2,
  FileJson,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { Button } from "./DesignSystem";
import type { DocumentSummaryResponse } from "../../types";

interface RAGSummaryReportProps {
  report: DocumentSummaryResponse;
  onSelectDoc?: (docId: number) => void;
}

export const RAGSummaryReport: React.FC<RAGSummaryReportProps> = ({
  report,
  onSelectDoc
}) => {
  const [expandedCitations, setExpandedCitations] = useState<Record<number, boolean>>({});

  const buildMarkdownExport = () => {
    const lines: string[] = [
      `# ${report.document_title}`,
      "",
      `- **Style**: ${report.metadata.style}`,
      `- **Model**: ${report.metadata.model_name}`,
      `- **Coverage**: ${report.metadata.chunks_processed}/${report.metadata.total_chunks} chunks across ${report.metadata.total_pages} page(s) (${report.metadata.batches_processed} batch(es))`,
      `- **Quality Checks**: ${report.metadata.quality_checks_passed ? "Passed" : "Passed with warnings"}`,
      "",
      "## Executive Summary",
      "",
      report.executive_summary,
      ""
    ];

    if (report.key_findings.length > 0) {
      lines.push("## Key Findings", "");
      report.key_findings.forEach((f, idx) => {
        const citeLabel = f.supported
          ? `Page ${f.page_number ?? "N/A"} · Chunk #${f.chunk_id}`
          : "Unverified";
        lines.push(`${idx + 1}. ${f.finding} _(${citeLabel})_`);
      });
      lines.push("");
    }

    if (report.important_topics.length > 0) {
      lines.push("## Important Topics", "");
      lines.push(report.important_topics.map((t) => `- ${t}`).join("\n"), "");
    }

    if (report.important_dates.length > 0) {
      lines.push("## Important Dates & Milestones", "");
      lines.push(report.important_dates.map((d) => `- ${d}`).join("\n"), "");
    }

    if (report.entities.length > 0) {
      lines.push("## Entities", "");
      lines.push(report.entities.map((e) => `- ${e}`).join("\n"), "");
    }

    lines.push("## Conclusions", "", report.conclusions, "");

    if (report.citations.length > 0) {
      lines.push("## Source Citations", "");
      report.citations.forEach((c) => {
        lines.push(
          `### ${c.document_name} — Page ${c.page_number ?? "N/A"} (Chunk #${c.chunk_id})`,
          "",
          `> ${c.supporting_excerpt}`,
          ""
        );
      });
    }

    if (report.unsupported_claims.length > 0) {
      lines.push("## Unsupported Claims Flagged", "");
      report.unsupported_claims.forEach((u) => lines.push(`- ${u}`));
      lines.push("");
    }

    return lines.join("\n");
  };

  const handleExportMarkdown = () => {
    const text = buildMarkdownExport();
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.document_title.replace(/[^a-z0-9_-]+/gi, "_")}_Summary.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.document_title.replace(/[^a-z0-9_-]+/gi, "_")}_Summary.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-canvas border border-hairline rounded-xl p-4 sm:p-5 space-y-5 text-ink font-sans">
      {/* Header & Exports */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-hairline">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-accent">
              {report.metadata.style} synthesis
            </span>
            <span className="text-[11px] font-mono text-ink-muted">
              {report.metadata.chunks_processed}/{report.metadata.total_chunks} chunks ·{" "}
              {report.metadata.total_pages} pages · {report.metadata.batches_processed} batch(es)
            </span>
          </div>
          <h3 className="text-base font-semibold text-ink tracking-tight truncate">
            {report.document_title}
          </h3>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <Button variant="secondary" size="sm" onClick={handleExportMarkdown}>
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Export .md</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportJson}>
            <FileJson className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Export .json</span>
          </Button>
        </div>
      </div>

      {/* Quality warnings / unsupported claims notice */}
      {(report.metadata.warnings.length > 0 || report.unsupported_claims.length > 0) && (
        <div className="p-3.5 rounded-lg bg-[var(--warning-soft)] border border-[var(--warning)]/25 space-y-1.5 text-xs">
          <div className="font-semibold text-[var(--warning)] flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Citation & quality verification notes</span>
          </div>
          {report.metadata.warnings.map((w, i) => (
            <p key={i} className="text-ink-secondary">
              • {w}
            </p>
          ))}
        </div>
      )}

      {/* Executive Summary */}
      <div className="p-4 rounded-lg bg-surface border border-hairline space-y-2">
        <h4 className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5 uppercase tracking-wider">
          <BookOpen className="w-3.5 h-3.5 text-accent" strokeWidth={1.5} />
          <span>Executive summary</span>
        </h4>
        <div className="text-[13.5px] text-ink leading-relaxed whitespace-pre-wrap break-words">
          {report.executive_summary}
        </div>
      </div>

      {/* Key Findings */}
      {report.key_findings.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5 uppercase tracking-wider">
            <Lightbulb className="w-3.5 h-3.5 text-accent" strokeWidth={1.5} />
            <span>Key findings ({report.key_findings.length})</span>
          </h4>
          <div className="grid grid-cols-1 gap-2.5">
            {report.key_findings.map((item, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-lg bg-surface border border-hairline flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
              >
                <p className="text-[13px] text-ink leading-relaxed">{item.finding}</p>
                {item.supported ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--positive-soft)] border border-[var(--positive)]/20 text-[var(--positive)] font-mono text-[11px] shrink-0">
                    <CheckCircle2 className="w-3 h-3" strokeWidth={2} />
                    <span>
                      p. {item.page_number ?? "—"} · #{item.chunk_id}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--warning-soft)] border border-[var(--warning)]/20 text-[var(--warning)] font-mono text-[11px] shrink-0">
                    <AlertTriangle className="w-3 h-3" strokeWidth={2} />
                    <span>Unverified</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Topics, Dates, Entities */}
      {(report.important_topics.length > 0 ||
        report.important_dates.length > 0 ||
        report.entities.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {report.important_topics.length > 0 && (
            <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2">
              <div className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                <span>Topics</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {report.important_topics.map((topic) => (
                  <span
                    key={topic}
                    className="px-2 py-0.5 rounded bg-canvas border border-hairline text-xs text-ink-secondary"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {report.important_dates.length > 0 && (
            <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2">
              <div className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                <span>Dates & milestones</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {report.important_dates.map((dt) => (
                  <span
                    key={dt}
                    className="px-2 py-0.5 rounded bg-canvas border border-hairline text-xs font-mono text-ink-secondary"
                  >
                    {dt}
                  </span>
                ))}
              </div>
            </div>
          )}

          {report.entities.length > 0 && (
            <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2">
              <div className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                <span>Entities</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {report.entities.map((ent) => (
                  <span
                    key={ent}
                    className="px-2 py-0.5 rounded bg-canvas border border-hairline text-xs text-ink-secondary"
                  >
                    {ent}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Conclusions */}
      <div className="p-4 rounded-lg bg-surface border border-hairline space-y-1.5">
        <h4 className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">
          Conclusions
        </h4>
        <p className="text-[13px] text-ink leading-relaxed">{report.conclusions}</p>
      </div>

      {/* Validated Citations */}
      {report.citations.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">
            Verified source citations ({report.citations.length})
          </h4>
          <div className="grid grid-cols-1 gap-2">
            {report.citations.map((cite) => {
              const isExpanded = !!expandedCitations[cite.chunk_id];
              return (
                <div
                  key={cite.chunk_id}
                  className="p-3 rounded-lg bg-surface border border-hairline space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectDoc && onSelectDoc(cite.document_id)}
                      className="font-semibold text-ink hover:text-accent transition-colors text-left"
                    >
                      {cite.document_name}
                    </button>
                    <span className="font-mono text-[11px] text-accent">
                      Page {cite.page_number ?? "—"} · Chunk #{cite.chunk_id}
                    </span>
                  </div>
                  <p
                    className={`text-ink-secondary leading-relaxed border-l-2 border-accent/35 pl-2.5 ${
                      isExpanded ? "whitespace-pre-wrap" : "line-clamp-2"
                    }`}
                  >
                    "{cite.supporting_excerpt}"
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCitations((prev) => ({
                        ...prev,
                        [cite.chunk_id]: !prev[cite.chunk_id]
                      }))
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp className="w-3 h-3" /> Collapse excerpt
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3 h-3" /> Expand excerpt
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default RAGSummaryReport;
