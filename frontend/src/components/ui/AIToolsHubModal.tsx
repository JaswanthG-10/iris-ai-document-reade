import React from "react";
import {
  X,
  FileText,
  Play,
  BookOpen,
  Scale,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
  Layers,
  AlignLeft
} from "lucide-react";
import { Button } from "./DesignSystem";

export interface AIToolOption {
  id: string;
  name: string;
  category: "Summarize" | "Study" | "Extract" | "Compare";
  description: string;
  icon: React.ElementType;
  promptQuery: string;
}

interface AIToolsHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRunTool: (promptQuery: string) => void;
}

export const AIToolsHubModal: React.FC<AIToolsHubModalProps> = ({
  isOpen,
  onClose,
  onRunTool
}) => {
  if (!isOpen) return null;

  const tools: AIToolOption[] = [
    {
      id: "exec_summary",
      name: "Executive summary",
      category: "Summarize",
      description: "High-level takeaways, findings, and strategic conclusions.",
      icon: FileText,
      promptQuery: "Provide a comprehensive executive summary highlighting core takeaways and key findings."
    },
    {
      id: "oneline_summary",
      name: "One-line thesis",
      category: "Summarize",
      description: "Distills the selected documents into a single thesis statement.",
      icon: AlignLeft,
      promptQuery: "Provide a one-line executive summary capturing the core thesis of this document."
    },
    {
      id: "academic_summary",
      name: "Academic synthesis",
      category: "Summarize",
      description: "Summarizes methodology, data points, and research conclusions.",
      icon: BookOpen,
      promptQuery: "Provide an academic and research summary detailing methodologies, key data points, and conclusions."
    },
    {
      id: "business_summary",
      name: "Business briefing",
      category: "Summarize",
      description: "Focuses on financial impact, operational metrics, and SLAs.",
      icon: Layers,
      promptQuery: "Provide a business executive summary detailing operational metrics, revenue impacts, and strategic goals."
    },
    {
      id: "flashcards",
      name: "Study flashcards",
      category: "Study",
      description: "Creates Q&A review cards grounded in the source text.",
      icon: BookOpen,
      promptQuery: "Generate a set of study flashcards with questions and verified answers based on this document."
    },
    {
      id: "quiz",
      name: "Comprehension quiz",
      category: "Study",
      description: "Generates multiple-choice questions with an answer key.",
      icon: HelpCircle,
      promptQuery: "Generate a 3-question comprehension quiz with multiple choices and an answer key based on this document."
    },
    {
      id: "action_items",
      name: "Extract action items",
      category: "Extract",
      description: "Identifies tasks, responsibilities, and upcoming deliverables.",
      icon: CheckCircle2,
      promptQuery: "Extract all action items, task deliverables, and operational responsibilities from this document."
    },
    {
      id: "simplify",
      name: "Plain-language glossary",
      category: "Extract",
      description: "Explains technical jargon and acronyms in simple language.",
      icon: ShieldCheck,
      promptQuery: "Identify any complex jargon, acronyms, or technical terms in this document and explain them in simple language."
    },
    {
      id: "compare",
      name: "Compare documents",
      category: "Compare",
      description: "Contrasts overlapping clauses, specifications, and differences.",
      icon: Scale,
      promptQuery: "Perform a comparative analysis contrasting key differences, overlaps, and conflicting points between the selected documents."
    }
  ];

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 font-sans"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tools-hub-title"
        className="bg-surface border border-hairline rounded-xl p-6 max-w-3xl w-full shadow-[var(--shadow-popover)] space-y-5 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-start justify-between border-b border-hairline pb-4 gap-4">
          <div>
            <h2 id="tools-hub-title" className="text-base font-semibold text-ink tracking-tight">
              Analysis workflows
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Run a structured prompt across your selected document scope
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close analysis workflows"
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline text-ink-muted hover:text-ink transition-colors shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="overflow-y-auto pr-1 flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <div
                key={tool.id}
                className="p-4 rounded-xl bg-canvas border border-hairline hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-8 h-8 rounded-lg bg-surface border border-hairline text-accent flex items-center justify-center">
                      <Icon className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <span className="text-[11px] text-ink-muted font-medium px-2 py-0.5 rounded bg-surface border border-hairline">
                      {tool.category}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-[13px] font-semibold text-ink">{tool.name}</h3>
                    <p className="text-xs text-ink-secondary leading-relaxed mt-1">
                      {tool.description}
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onRunTool(tool.promptQuery);
                    onClose();
                  }}
                  className="w-full"
                >
                  <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Run workflow</span>
                </Button>
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-hairline flex items-center justify-between text-xs text-ink-muted">
          <span>All outputs include page-level source citations</span>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};
