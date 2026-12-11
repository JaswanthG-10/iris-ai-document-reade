import React from "react";
import { Search, Menu, Upload, Sun, Moon } from "lucide-react";
import { Button } from "../ui/DesignSystem";
import { useTheme } from "../../context/ThemeContext";
import type { NavigationTab } from "../../types";

interface TopHeaderProps {
  onOpenCommandPalette: () => void;
  onOpenUpload: () => void;
  activeTab: NavigationTab;
  documentTitle?: string;
  onToggleMobileMenu?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenCommandPalette,
  onOpenUpload,
  activeTab,
  documentTitle,
  onToggleMobileMenu
}) => {
  const { theme, toggleTheme } = useTheme();

  const getBreadcrumbTitle = () => {
    if (documentTitle) return documentTitle;
    switch (activeTab) {
      case "dashboard":
        return "Overview";
      case "library":
        return "My Documents";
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

  return (
    <header className="h-14 bg-sidebar border-b border-hairline px-4 sm:px-6 flex items-center justify-between z-20 shrink-0 select-none">
      {/* Left: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="lg:hidden h-9 w-9 flex items-center justify-center rounded-lg bg-surface border border-hairline text-ink-secondary hover:text-ink hover:bg-raised transition-colors duration-150"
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

      {/* Right: Command Search + Theme Toggle + Quick Upload */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="h-8 flex items-center gap-2.5 px-2.5 sm:px-3 rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] text-ink-secondary hover:text-ink text-xs transition-[background-color,border-color,color] duration-150 ease-editorial"
        >
          <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
          <span className="hidden md:inline text-ink-muted">Quick jump or search...</span>
          <span className="md:hidden text-ink-muted">Search</span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-surface text-[10px] font-mono text-ink-muted border border-hairline">
            Ctrl K
          </kbd>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="h-8 w-8 flex items-center justify-center rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] text-ink-secondary hover:text-ink transition-colors"
        >
          {theme === "dark" ? (
            <Sun className="w-3.5 h-3.5" strokeWidth={1.5} />
          ) : (
            <Moon className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
        </button>

        <Button
          size="sm"
          onClick={onOpenUpload}
          className="hidden sm:inline-flex"
        >
          <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Upload</span>
        </Button>
      </div>
    </header>
  );
};
