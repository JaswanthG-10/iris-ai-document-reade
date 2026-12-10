import React, { useState, useRef, useEffect } from "react";
import { Building2, Sun, Moon, Keyboard, HardDrive, LogOut, ChevronDown } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

export const ProfileDropdown: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const initial = user?.name ? user.name[0].toUpperCase() : "I";

  return (
    <div className="relative font-sans" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2.5 h-9 px-2 rounded-lg hover:bg-raised transition-colors duration-150 ease-editorial"
      >
        <div className="w-7 h-7 rounded-lg bg-raised border border-hairline flex items-center justify-center text-xs font-medium text-ink">
          {initial}
        </div>
        <div className="hidden sm:block text-left">
          <div className="text-xs font-medium text-ink leading-tight">{user?.name || "Workspace user"}</div>
          <div className="text-[11px] text-ink-muted leading-tight">{user?.email || "user@iris.ai"}</div>
        </div>
        <ChevronDown className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-60 bg-surface border border-hairline rounded-xl shadow-[var(--shadow-popover)] p-1.5 z-50 text-xs space-y-0.5">
          <div className="px-2.5 py-2 border-b border-hairline">
            <div className="font-medium text-ink">{user?.name || "Workspace user"}</div>
            <div className="text-[11px] text-ink-muted truncate">{user?.email || "user@iris.ai"}</div>
          </div>

          <button
            onClick={() => {
              alert("Workspace: Iris Main Workspace");
              setIsOpen(false);
            }}
            className="w-full h-8 flex items-center gap-2.5 px-2.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
          >
            <Building2 className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
            <span>Main workspace</span>
          </button>

          <button
            onClick={() => {
              toggleTheme();
              setIsOpen(false);
            }}
            className="w-full h-8 flex items-center justify-between px-2.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
          >
            <div className="flex items-center gap-2.5">
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
              ) : (
                <Moon className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
              )}
              <span>Appearance</span>
            </div>
            <span className="text-[11px] text-ink-muted capitalize">{theme}</span>
          </button>

          <button
            onClick={() => {
              alert("Keyboard shortcuts:\n• Ctrl/Cmd+K: Quick search and commands\n• Esc: Close dialogs");
              setIsOpen(false);
            }}
            className="w-full h-8 flex items-center gap-2.5 px-2.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
          >
            <Keyboard className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
            <span>Keyboard shortcuts</span>
          </button>

          <div className="px-2.5 py-2 border-t border-b border-hairline space-y-1.5 my-1">
            <div className="flex justify-between text-[11px] tabular-nums">
              <span className="text-ink-muted flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} /> Storage
              </span>
              <span className="font-mono text-ink-secondary">1.42 / 5.00 GB</span>
            </div>
            <div className="w-full h-1.5 bg-raised rounded-full overflow-hidden">
              <div className="h-full bg-accent rounded-full" style={{ width: "28.4%" }} />
            </div>
          </div>

          <button
            onClick={() => {
              logout();
              setIsOpen(false);
            }}
            className="w-full h-8 flex items-center gap-2.5 px-2.5 rounded-lg text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span className="font-medium">Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
};
