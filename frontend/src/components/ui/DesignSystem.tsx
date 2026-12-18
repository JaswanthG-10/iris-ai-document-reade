import React, { useState, useEffect } from "react";
import {
  Search,
  LayoutDashboard,
  FolderOpen,
  MessageSquare,
  Layers,
  Upload,
  Settings,
  ArrowRight,
  FileText,
  AlertCircle,
  RefreshCw
} from "lucide-react";
import type { Document, DocumentStatus } from "../../types";

export const IrisMark: React.FC<{ className?: string }> = ({ className = "w-5 h-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="4.25" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
  </svg>
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  isLoading = false,
  className = "",
  disabled,
  ...props
}) => {
  const base =
    "inline-flex items-center justify-center font-medium rounded-lg transition-[background-color,border-color,color,transform,opacity] duration-150 ease-editorial focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] cursor-pointer select-none";

  const variants = {
    primary:
      "bg-accent hover:bg-accent-hover text-accent-fg shadow-[0_1px_2px_rgba(36,88,199,0.18)]",
    secondary:
      "bg-surface hover:bg-raised text-ink border border-hairline hover:border-[var(--border-strong)] shadow-[var(--shadow-card)]",
    outline:
      "bg-transparent border border-hairline hover:border-[var(--border-strong)] text-ink hover:bg-raised/60",
    ghost:
      "bg-transparent text-ink-secondary hover:text-ink hover:bg-raised/80",
    danger:
      "bg-[var(--danger)] hover:opacity-90 text-white"
  };

  const sizes = {
    sm: "h-8 px-3 text-xs gap-1.5",
    md: "h-9 px-3.5 text-[13px] gap-2",
    lg: "h-10 px-4 text-sm gap-2"
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading && (
        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
      )}
      {children}
    </button>
  );
};

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}> = ({ children, className = "", interactive = false, onClick }) => (
  <div
    onClick={onClick}
    className={`bg-surface border border-hairline rounded-xl shadow-[var(--shadow-card)] transition-[background-color,border-color] duration-150 ease-editorial ${
      interactive
        ? "hover:border-[var(--border-strong)] hover:bg-raised/40 cursor-pointer"
        : ""
    } ${className}`}
  >
    {children}
  </div>
);

export const Badge: React.FC<{
  children: React.ReactNode;
  variant?: "indigo" | "emerald" | "amber" | "rose" | "cyan" | "neutral";
  className?: string;
}> = ({ children, variant = "neutral", className = "" }) => {
  const styles = {
    neutral: "bg-raised text-ink-secondary border-hairline",
    indigo: "bg-accent-soft text-accent-ink border-accent/20",
    emerald: "bg-[var(--positive-soft)] text-[var(--positive)] border-[var(--positive)]/20",
    cyan: "bg-accent-soft text-accent-ink border-accent/20",
    amber: "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/20",
    rose: "bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/20"
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${styles[variant]} ${className}`}
    >
      {children}
    </span>
  );
};

export type NormalizedDocState = "Uploading" | "Processing" | "Indexing" | "Ready" | "Failed";

export function normalizeDocStatus(status: DocumentStatus | string): NormalizedDocState {
  if (status === "Uploaded") return "Uploading";
  if (status === "Validating" || status === "Extracting" || status === "Chunking") return "Processing";
  if (status === "Embedding" || status === "Indexing") return "Indexing";
  if (status === "Ready") return "Ready";
  return "Failed";
}

export const StatusBadge: React.FC<{ status: DocumentStatus | string; showBackendStage?: boolean }> = ({
  status,
  showBackendStage = false
}) => {
  const normalized = normalizeDocStatus(status);
  const config: Record<
    NormalizedDocState,
    { variant: "indigo" | "emerald" | "amber" | "rose" | "neutral"; dot: string; pulse?: boolean }
  > = {
    Uploading: { variant: "indigo", dot: "bg-accent", pulse: true },
    Processing: { variant: "amber", dot: "bg-[var(--warning)]", pulse: true },
    Indexing: { variant: "indigo", dot: "bg-accent", pulse: true },
    Ready: { variant: "emerald", dot: "bg-[var(--positive)]" },
    Failed: { variant: "rose", dot: "bg-[var(--danger)]" }
  };

  const c = config[normalized];
  const label = showBackendStage && status !== normalized ? `${normalized} (${status})` : normalized;

  return (
    <Badge variant={c.variant}>
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.dot} ${c.pulse ? "animate-pulse" : ""}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </Badge>
  );
};

export const FileTypeBadge: React.FC<{ fileType: string }> = ({ fileType }) => {
  const ext = (fileType || "doc").toLowerCase();
  const styles: Record<string, string> = {
    pdf: "bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/20",
    docx: "bg-accent-soft text-accent-ink border-accent/20",
    doc: "bg-accent-soft text-accent-ink border-accent/20",
    txt: "bg-raised text-ink-secondary border-hairline"
  };

  return (
    <span
      className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-mono font-medium uppercase border ${
        styles[ext] || styles.txt
      }`}
    >
      {ext}
    </span>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`bg-raised animate-pulse rounded-lg ${className}`} />
);

export const EmptyStateBlock: React.FC<{
  icon: React.ElementType;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction
}) => (
  <div className="p-10 rounded-xl bg-surface border border-hairline text-center space-y-3.5 max-w-md mx-auto">
    <div className="w-10 h-10 rounded-lg bg-raised border border-hairline text-ink-muted flex items-center justify-center mx-auto">
      <Icon className="w-5 h-5" strokeWidth={1.5} />
    </div>
    <div className="space-y-1">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="text-xs text-ink-secondary leading-relaxed">{description}</p>
    </div>
    {(actionLabel || secondaryLabel) && (
      <div className="flex items-center justify-center gap-2 pt-1">
        {actionLabel && onAction && (
          <Button size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
        {secondaryLabel && onSecondaryAction && (
          <Button size="sm" variant="secondary" onClick={onSecondaryAction}>
            {secondaryLabel}
          </Button>
        )}
      </div>
    )}
  </div>
);

export const ErrorStateBlock: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = "Unable to load data", message, onRetry }) => (
  <div className="p-6 rounded-xl bg-surface border border-[var(--danger)]/25 text-center space-y-3 max-w-md mx-auto">
    <div className="w-10 h-10 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/20 text-[var(--danger)] flex items-center justify-center mx-auto">
      <AlertCircle className="w-5 h-5" strokeWidth={1.5} />
    </div>
    <div className="space-y-1">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="text-xs text-ink-secondary leading-relaxed">{message}</p>
    </div>
    {onRetry && (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
        <span>Retry</span>
      </Button>
    )}
  </div>
);

export const CommandPalette: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSelectAction: (action: string) => void;
  documents?: Document[];
  onSelectDoc?: (id: number) => void;
}> = ({ isOpen, onClose, onSelectAction, documents = [], onSelectDoc }) => {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const actions = [
    { id: "dashboard", label: "Overview", meta: "Workspace dashboard", icon: LayoutDashboard },
    { id: "library", label: "My Documents", meta: "Browse and manage files", icon: FolderOpen },
    { id: "chat", label: "AI Assistant", meta: "Ask citation-backed questions", icon: MessageSquare },
    { id: "search", label: "Semantic Search", meta: "Search across indexed passages", icon: Search },
    { id: "collections", label: "Collections & Workflows", meta: "Summarize, compare, and organize", icon: Layers },
    { id: "upload", label: "Upload Documents", meta: "Add PDF, DOCX, or TXT files", icon: Upload },
    { id: "settings", label: "Settings", meta: "Models, ingestion, and theme", icon: Settings }
  ];

  const q = query.trim().toLowerCase();
  const filteredActions = actions.filter(
    (a) => a.label.toLowerCase().includes(q) || a.meta.toLowerCase().includes(q)
  );

  const filteredDocs = q
    ? documents.filter((d) => d.display_name.toLowerCase().includes(q)).slice(0, 5)
    : documents.slice(0, 3);

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-start justify-center pt-20 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-surface border border-hairline rounded-xl shadow-[var(--shadow-popover)] overflow-hidden"
      >
        <div className="flex items-center px-4 h-12 border-b border-hairline gap-3">
          <Search className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, command, or document..."
            className="w-full bg-transparent text-sm text-ink placeholder-ink-muted focus:outline-none"
          />
          <button
            onClick={onClose}
            className="px-1.5 py-0.5 text-[11px] font-mono text-ink-muted hover:text-ink bg-raised border border-hairline rounded"
          >
            Esc
          </button>
        </div>

        <div className="p-2 space-y-2 max-h-96 overflow-y-auto">
          {filteredActions.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 text-[11px] font-medium text-ink-muted uppercase tracking-wider">
                Navigation & Actions
              </div>
              {filteredActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    onClick={() => {
                      onSelectAction(act.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-2.5 h-9 rounded-lg text-sm text-ink hover:bg-raised transition-colors duration-150 ease-editorial text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
                      <span className="font-medium text-[13px] truncate">{act.label}</span>
                      <span className="text-xs text-ink-muted truncate hidden sm:inline">{act.meta}</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                  </button>
                );
              })}
            </div>
          )}

          {filteredDocs.length > 0 && onSelectDoc && (
            <div className="space-y-0.5 pt-1 border-t border-hairline">
              <div className="px-2.5 py-1 text-[11px] font-medium text-ink-muted uppercase tracking-wider">
                Documents
              </div>
              {filteredDocs.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => {
                    onSelectDoc(doc.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-2.5 h-9 rounded-lg text-sm text-ink hover:bg-raised transition-colors duration-150 ease-editorial text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
                    <span className="font-medium text-[13px] truncate">{doc.display_name}</span>
                  </div>
                  <span className="text-[11px] font-mono text-ink-muted uppercase shrink-0">
                    {doc.file_type}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredActions.length === 0 && filteredDocs.length === 0 && (
            <div className="px-3 py-8 text-center text-xs text-ink-muted">
              No matching commands or documents
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
