import React from "react";
import { Search, Menu } from "lucide-react";
import { ProfileDropdown } from "../ui/ProfileDropdown";
import type { NavigationTab } from "../../types";

interface TopHeaderProps {
  onOpenCommandPalette: () => void;
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  onToggleMobileMenu?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenCommandPalette,
  activeTab,
  onToggleMobileMenu
}) => {
  const getBreadcrumbTitle = () => {
    switch (activeTab) {
      case "dashboard":
        return "Overview";
      case "library":
        return "Document library";
      case "chat":
        return "Chat console";
      case "prompts":
        return "Analysis views";
      case "settings":
        return "Settings";
      default:
        return "Overview";
    }
  };

  return (
    <header className="h-14 bg-canvas border-b border-hairline px-4 sm:px-6 flex items-center justify-between z-20 shrink-0 select-none">
      {/* Left: Mobile Menu + Page Context */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            onClick={onToggleMobileMenu}
            className="lg:hidden h-9 w-9 flex items-center justify-center rounded-lg bg-surface border border-hairline text-ink-secondary hover:text-ink hover:bg-raised transition-colors duration-150"
            aria-label="Toggle navigation menu"
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}

        <div className="flex items-center gap-2 text-sm truncate">
          <span className="text-ink-muted hidden sm:inline">Iris AI</span>
          <span className="text-ink-muted hidden sm:inline">/</span>
          <span className="text-ink font-medium tracking-tight truncate">
            {getBreadcrumbTitle()}
          </span>
        </div>
      </div>

      {/* Right: Search & Profile */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenCommandPalette}
          className="h-9 flex items-center gap-2.5 px-3 rounded-lg bg-surface border border-hairline hover:border-[var(--border-strong)] text-ink-secondary hover:text-ink text-xs transition-[background-color,border-color,color] duration-150 ease-editorial"
        >
          <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} />
          <span className="hidden md:inline text-ink-muted">Search</span>
          <span className="md:hidden text-ink-muted">Search</span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-raised text-[11px] font-mono text-ink-muted border border-hairline">
            Ctrl K
          </kbd>
        </button>

        <div className="h-4 w-px bg-hairline hidden sm:block" />

        <ProfileDropdown />
      </div>
    </header>
  );
};
