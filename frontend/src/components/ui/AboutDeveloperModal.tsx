import React, { useEffect, useState } from "react";
import { X, HelpCircle, Keyboard, Activity } from "lucide-react";
import { Button, IrisMark } from "./DesignSystem";
import { healthApi } from "../../services/api";
import type { HealthStatus } from "../../types";

interface AboutDeveloperModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutDeveloperModal: React.FC<AboutDeveloperModalProps> = ({ isOpen, onClose }) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    healthApi.check().then(setHealth).catch(() => setHealth(null));
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 font-sans"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-support-title"
        className="bg-surface border border-hairline rounded-xl p-6 max-w-lg w-full shadow-[var(--shadow-popover)] space-y-5 relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close help dialog"
          className="absolute top-4 right-4 h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline text-ink-muted hover:text-ink transition-colors"
        >
          <X className="w-4 h-4" strokeWidth={1.5} />
        </button>

        <div className="flex items-center gap-3.5 pr-8">
          <div className="w-10 h-10 rounded-lg bg-accent text-accent-fg flex items-center justify-center shrink-0">
            <IrisMark className="w-5 h-5" />
          </div>
          <div>
            <h2 id="help-support-title" className="text-base font-semibold text-ink">
              Help & Support
            </h2>
            <p className="text-xs text-ink-secondary">
              Iris AI Document Intelligence · Workspace Guide
            </p>
          </div>
        </div>

        <div className="space-y-2.5 text-xs text-ink-secondary">
          <div className="p-3.5 rounded-lg bg-canvas border border-hairline space-y-1.5">
            <div className="font-semibold text-ink flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-accent" strokeWidth={1.5} />
              <span>Supported file formats & limits</span>
            </div>
            <p className="leading-relaxed">
              Upload PDF (text, scanned OCR, and mixed), DOCX, and TXT files up to{" "}
              <span className="font-mono text-ink">
                {health?.config.max_file_size_mb ?? 20} MB
              </span>{" "}
              and{" "}
              <span className="font-mono text-ink">
                {health?.config.max_pdf_pages ?? 500} pages
              </span>
              .
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-canvas border border-hairline space-y-1.5">
            <div className="font-semibold text-ink flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5 text-accent" strokeWidth={1.5} />
              <span>Keyboard shortcuts</span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <div className="flex items-center justify-between">
                <span>Quick search</span>
                <kbd className="px-1.5 py-0.5 rounded bg-surface border border-hairline font-mono text-[10px]">
                  Ctrl + K
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Close modal</span>
                <kbd className="px-1.5 py-0.5 rounded bg-surface border border-hairline font-mono text-[10px]">
                  Esc
                </kbd>
              </div>
            </div>
          </div>

          {health && (
            <div className="p-3.5 rounded-lg bg-canvas border border-hairline space-y-1.5">
              <div className="font-semibold text-ink flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-accent" strokeWidth={1.5} />
                <span>Live backend status</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]">
                <span>API: {health.status}</span>
                <span>DB: {health.database}</span>
                <span>Vectors: {health.vector_database}</span>
                <span>OCR: {health.ocr.available ? "ready" : "unavailable"}</span>
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-hairline flex items-center justify-between">
          <span className="text-xs text-ink-muted font-mono">Iris AI Workspace</span>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};
