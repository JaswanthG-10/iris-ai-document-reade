import React, { useState, useRef, useEffect, useMemo } from "react";
import { Search, Menu, Upload, Bell, AlertCircle, Loader2 } from "lucide-react";
import { Button, normalizeDocStatus } from "../ui/DesignSystem";
import { useAuth } from "../../context/AuthContext";
import type { Document, NavigationTab } from "../../types";

interface TopHeaderProps {
  onOpenCommandPalette: () => void;
  onOpenUpload: () => void;
  activeTab: NavigationTab;
  documentTitle?: string;
  onToggleMobileMenu?: () => void;
  documents?: Document[];
  onSelectDoc?: (docId: number) => void;
  onOpenSettings?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenCommandPalette,
  onOpenUpload,
  activeTab,
  documentTitle,
  onToggleMobileMenu,
  documents = [],
  onSelectDoc,
  onOpenSettings
}) => {
  const { user } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Only surface real notifications from failed or active-pipeline documents
  const notifications = useMemo(() => {
    return documents
      .filter((d) => {
        const s = normalizeDocStatus(d.status);
        return s === "Failed" || s === "Uploading" || s === "Processing" || s === "Indexing";
      })
      .slice(0, 6);
  }, [documents]);

  const getBreadcrumbTitle = () => {
    if (documentTitle) return documentTitle;
    switch (activeTab) {
      case "dashboard":
        return "Overview";
      case "library":
        return "My Documents";
      case "agents":
        return "Multi-Agent Lab";
      case "chat":
        return "AI Assistant";
      case "search":
        return "Search";
      case "collections":
        return "Collections";
      case "settings":
        return "Settings";
      default:
        return "Overview";
    }
  };

  const userInitial = user?.name ? user.name[0].toUpperCase() : "U";

  return (
    <header className="h-[58px] bg-surface border-b border-hairline px-4 sm:px-6 flex items-center justify-between gap-3 z-20 shrink-0 select-none">
      {/* Left: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="lg:hidden h-9 w-9 flex items-center justify-center rounded-lg bg-canvas border border-hairline text-ink-secondary hover:text-ink hover:bg-raised transition-colors duration-150 shrink-0"
            aria-label="Toggle navigation menu"
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}

        <div className="flex items-center gap-2 text-[13px] truncate">
          <span className="text-ink-muted hidden sm:inline">Iris AI</span>
          <span className="text-ink-muted hidden sm:inline">/</span>
          {documentTitle && (
            <>
              <span className="text-ink-muted hidden md:inline">My Documents</span>
              <span className="text-ink-muted hidden md:inline">/</span>
            </>
          )}
          <span className="text-ink font-medium tracking-tight truncate">
            {getBreadcrumbTitle()}
          </span>
        </div>
      </div>

      {/* Right: Global Search + Conditional Notifications + Upload + User Avatar */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="h-9 flex items-center justify-between gap-4 px-3 rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] text-ink-secondary hover:text-ink text-xs transition-[background-color,border-color,color] duration-150 ease-editorial sm:min-w-[230px] md:min-w-[280px]"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
            <span className="hidden sm:inline text-ink-muted truncate">Search your documents...</span>
            <span className="sm:hidden text-ink-muted">Search</span>
          </span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-surface text-[10px] font-mono text-ink-muted border border-hairline shrink-0">
            Ctrl K
          </kbd>
        </button>

        {notifications.length > 0 && (
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label={`Notifications (${notifications.length})`}
              className="relative h-9 w-9 flex items-center justify-center rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] text-ink-secondary hover:text-ink transition-colors"
            >
              <Bell className="w-4 h-4" strokeWidth={1.5} />
              <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[var(--danger)]" />
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-surface border border-hairline rounded-xl shadow-[var(--shadow-popover)] p-2 z-50 space-y-1">
                <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Document alerts ({notifications.length})
                </div>
                {notifications.map((doc) => {
                  const isFailed = normalizeDocStatus(doc.status) === "Failed";
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (onSelectDoc) onSelectDoc(doc.id);
                      }}
                      className="w-full p-2 rounded-lg hover:bg-raised text-left flex items-start gap-2.5 text-xs transition-colors"
                    >
                      {isFailed ? (
                        <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" strokeWidth={1.75} />
                      ) : (
                        <Loader2 className="w-4 h-4 text-accent-secondary animate-spin shrink-0 mt-0.5" strokeWidth={1.75} />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">{doc.display_name}</p>
                        <p className="text-[11px] text-ink-secondary truncate">
                          {isFailed ? doc.error_message || "Processing failed" : `Status: ${doc.status}`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <Button
          size="sm"
          onClick={onOpenUpload}
          className="h-9 hidden sm:inline-flex"
        >
          <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Upload</span>
        </Button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={user?.name || "Account settings"}
          aria-label="Open account settings"
          className="h-9 w-9 rounded-full bg-accent text-accent-fg font-semibold text-xs flex items-center justify-center shrink-0 hover:bg-accent-hover transition-colors"
        >
          {userInitial}
        </button>
      </div>
    </header>
  );
};
