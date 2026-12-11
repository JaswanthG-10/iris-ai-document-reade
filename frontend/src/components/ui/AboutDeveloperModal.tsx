import React from "react";
import { X, Code2, Layers } from "lucide-react";
import { Button, IrisMark } from "./DesignSystem";

interface AboutDeveloperModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutDeveloperModal: React.FC<AboutDeveloperModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const stack = [
    "React 19",
    "TypeScript",
    "Tailwind CSS",
    "Framer Motion",
    "FastAPI",
    "Python",
    "ChromaDB",
    "Gemini 2.0 Flash",
    "SQLite"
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
        aria-labelledby="about-dev-title"
        className="bg-surface border border-hairline rounded-xl p-6 max-w-lg w-full shadow-[var(--shadow-popover)] space-y-5 relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close specifications"
          className="absolute top-4 right-4 h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline text-ink-muted hover:text-ink transition-colors"
        >
          <X className="w-4 h-4" strokeWidth={1.5} />
        </button>

        <div className="flex items-center gap-3.5 pr-8">
          <div className="w-10 h-10 rounded-lg bg-accent text-accent-fg flex items-center justify-center shrink-0">
            <IrisMark className="w-5 h-5" />
          </div>
          <div>
            <h2 id="about-dev-title" className="text-base font-semibold text-ink">
              Iris AI · System specifications
            </h2>
            <p className="text-xs text-ink-secondary">
              Built by Jaswanth G · Full-Stack & AI Systems
            </p>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-canvas border border-hairline text-xs text-ink-secondary leading-relaxed">
          Retrieval-augmented document reading platform supporting multi-format ingestion, OCR extraction, scoped vector search, and page-level source citations.
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-ink flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
            <span>Technology stack</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stack.map((tech) => (
              <span
                key={tech}
                className="px-2.5 py-1 rounded-md bg-canvas border border-hairline text-xs text-ink-secondary font-mono"
              >
                {tech}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-ink flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
            <span>Architecture highlights</span>
          </div>
          <ul className="space-y-1.5 text-xs text-ink-secondary list-disc list-inside">
            <li>Cosine vector retrieval scoped per user workspace</li>
            <li>Page-numbered citation matching with expandable excerpts</li>
            <li>OCR fallback for scanned PDFs</li>
          </ul>
        </div>

        <div className="pt-3 border-t border-hairline flex items-center justify-between">
          <span className="text-xs text-ink-muted font-mono">Iris AI Document Intelligence</span>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};
