import React, { useState, useEffect } from "react";
import {
  Search,
  LayoutDashboard,
  FolderOpen,
  MessageSquare,
  SlidersHorizontal,
  Upload,
  Settings,
  ArrowRight
} from "lucide-react";

export const IrisMark: React.FC<{ className?: string }> = ({ className = "w-5 h-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="1.25" fill="currentColor" />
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
    "inline-flex items-center justify-center font-medium rounded-lg transition-[background-color,border-color,color,transform,opacity] duration-150 ease-editorial focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] cursor-pointer select-none";

  const variants = {
    primary:
      "bg-accent hover:bg-accent-hover text-accent-fg shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]",
    secondary:
      "bg-raised hover:bg-surface text-ink border border-hairline hover:border-[var(--border-strong)]",
    outline:
      "bg-transparent border border-hairline hover:border-[var(--border-strong)] text-ink hover:bg-raised/60",
    ghost:
      "bg-transparent text-ink-secondary hover:text-ink hover:bg-raised/70",
    danger:
      "bg-[var(--danger)] hover:opacity-90 text-white"
  };

  const sizes = {
    sm: "h-8 px-3 text-xs gap-1.5",
    md: "h-9 px-4 text-sm gap-2",
    lg: "h-11 px-5 text-sm gap-2"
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
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${styles[variant]} ${className}`}
    >
      {children}
    </span>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`bg-raised rounded-lg ${className}`} />
);

export const CommandPalette: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSelectAction: (action: string) => void;
}> = ({ isOpen, onClose, onSelectAction }) => {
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
    { id: "dashboard", label: "Overview", meta: "Workspace home", icon: LayoutDashboard },
    { id: "library", label: "Document library", meta: "Browse and manage files", icon: FolderOpen },
    { id: "chat", label: "Chat console", meta: "Ask grounded questions", icon: MessageSquare },
    { id: "prompts", label: "Analysis views", meta: "Run preset workflows", icon: SlidersHorizontal },
    { id: "upload", label: "Upload document", meta: "Add PDF, DOCX, or TXT", icon: Upload },
    { id: "settings", label: "Settings", meta: "Preferences and data", icon: Settings }
  ];

  const filtered = actions.filter(
    (a) =>
      a.label.toLowerCase().includes(query.toLowerCase()) ||
      a.meta.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-50 flex items-start justify-center pt-20 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-surface border border-hairline rounded-2xl shadow-[var(--shadow-popover)] overflow-hidden"
      >
        <div className="flex items-center px-4 h-12 border-b border-hairline gap-3">
          <Search className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full bg-transparent text-sm text-ink placeholder-ink-muted focus:outline-none"
          />
          <button
            onClick={onClose}
            className="px-1.5 py-0.5 text-[11px] font-mono text-ink-muted hover:text-ink bg-raised border border-hairline rounded"
          >
            Esc
          </button>
        </div>

        <div className="p-2 space-y-1 max-h-80 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-sm text-ink-muted">
              No matching commands
            </div>
          ) : (
            filtered.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  onClick={() => {
                    onSelectAction(act.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 h-10 rounded-lg text-sm text-ink hover:bg-raised transition-colors duration-150 ease-editorial text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
                    <span className="font-medium truncate">{act.label}</span>
                    <span className="text-xs text-ink-muted truncate hidden sm:inline">{act.meta}</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
