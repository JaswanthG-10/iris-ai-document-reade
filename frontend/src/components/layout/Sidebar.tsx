import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Home,
  FolderOpen,
  MessageSquare,
  Search,
  Layers,
  Settings,
  HelpCircle,
  X,
  Sun,
  Moon,
  LogOut,
  ChevronUp,
  Keyboard
} from "lucide-react";
import { IrisMark } from "../ui/DesignSystem";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useToast } from "../../context/ToastContext";
import type { NavigationTab } from "../../types";

interface SidebarProps {
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  onOpenHelpSupport?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  documentCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  onOpenHelpSupport,
  mobileOpen = false,
  onCloseMobile,
  documentCount
}) => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const primaryNav = [
    { id: "dashboard" as NavigationTab, label: "Overview", icon: Home },
    { id: "library" as NavigationTab, label: "My Documents", icon: FolderOpen, badge: documentCount },
    { id: "chat" as NavigationTab, label: "AI Assistant", icon: MessageSquare },
    { id: "search" as NavigationTab, label: "Search", icon: Search },
    { id: "collections" as NavigationTab, label: "Collections", icon: Layers }
  ];

  const handleSelectTab = (tab: NavigationTab) => {
    setActiveTab(tab);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const userInitial = user?.name ? user.name[0].toUpperCase() : "U";

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full px-3.5 py-4 text-ink font-sans select-none">
      {/* Top: Brand + Navigation */}
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-0.5">
          <button
            type="button"
            onClick={() => handleSelectTab("dashboard")}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-accent text-accent-fg flex items-center justify-center shrink-0 shadow-[0_1px_3px_rgba(39,38,95,0.22)]">
              <IrisMark className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-semibold tracking-tight text-ink leading-tight">
                Iris AI
              </div>
              <p className="text-[11px] text-ink-muted leading-tight">Document Intelligence</p>
            </div>
          </button>

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="lg:hidden text-ink-muted hover:text-ink p-1.5 rounded-lg hover:bg-raised transition-colors duration-150"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          )}
        </div>

        <div className="space-y-5">
          <nav className="space-y-1" aria-label="Primary navigation">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`w-full h-9 flex items-center justify-between px-3 rounded-lg text-[13px] relative transition-[background-color,color] duration-150 ease-editorial ${
                    isActive
                      ? "bg-accent-soft text-accent-ink font-medium"
                      : "text-ink-secondary hover:text-ink hover:bg-raised font-normal"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-indicator"
                      aria-hidden="true"
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-accent"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? "text-accent-ink" : "text-ink-muted"}`}
                      strokeWidth={1.75}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === "number" && item.badge > 0 && (
                    <span
                      className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                        isActive ? "bg-accent/10 text-accent-ink" : "bg-raised text-ink-muted"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-hairline space-y-1">
            <button
              type="button"
              onClick={() => handleSelectTab("settings")}
              className={`w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-[13px] relative transition-[background-color,color] duration-150 ease-editorial ${
                activeTab === "settings"
                  ? "bg-accent-soft text-accent-ink font-medium"
                  : "text-ink-secondary hover:text-ink hover:bg-raised font-normal"
              }`}
            >
              {activeTab === "settings" && (
                <motion.span
                  layoutId="sidebar-active-indicator"
                  aria-hidden="true"
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-accent"
                />
              )}
              <Settings
                className={`w-4 h-4 shrink-0 ${activeTab === "settings" ? "text-accent-ink" : "text-ink-muted"}`}
                strokeWidth={1.75}
              />
              <span className="truncate">Settings</span>
            </button>

            {onOpenHelpSupport && (
              <button
                type="button"
                onClick={() => {
                  onOpenHelpSupport();
                  if (onCloseMobile) onCloseMobile();
                }}
                className="w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-[13px] text-ink-secondary hover:text-ink hover:bg-raised font-normal transition-colors"
              >
                <HelpCircle className="w-4 h-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
                <span className="truncate">Help & Support</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom: User Profile & Dropdown */}
      <div className="pt-3 border-t border-hairline relative" ref={profileRef}>
        <AnimatePresence>
          {profileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="absolute bottom-full left-0 right-0 mb-2 bg-surface border border-hairline rounded-xl shadow-[var(--shadow-popover)] p-1.5 z-50 text-xs space-y-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  handleSelectTab("settings");
                  setProfileMenuOpen(false);
                }}
                className="w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
              >
                <Settings className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                <span>Account settings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setProfileMenuOpen(false);
                }}
                className="w-full h-8 flex items-center justify-between px-2.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
              >
                <span className="flex items-center gap-2">
                  {theme === "dark" ? (
                    <Sun className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                  )}
                  <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
                </span>
                <span className="text-[11px] font-mono text-ink-muted capitalize">{theme}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toast({
                    title: "Keyboard shortcuts",
                    description: "Press Ctrl/Cmd + K for quick document search, Esc to close dialogs."
                  });
                  setProfileMenuOpen(false);
                }}
                className="w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-raised transition-colors"
              >
                <Keyboard className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                <span>Keyboard shortcuts</span>
              </button>

              <div className="my-1 border-t border-hairline" />

              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  logout();
                }}
                className="w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors font-medium"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Sign out</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setProfileMenuOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-raised transition-colors duration-150 text-left"
          aria-expanded={profileMenuOpen}
          aria-label="Account menu"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-accent text-accent-fg font-semibold text-xs flex items-center justify-center shrink-0">
              {userInitial}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-ink truncate leading-tight">
                {user?.name || "Workspace User"}
              </div>
              <div className="text-[11px] text-ink-muted truncate leading-tight">
                {user?.email || "Account"}
              </div>
            </div>
          </div>
          <ChevronUp
            className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
              profileMenuOpen ? "rotate-180" : ""
            }`}
            strokeWidth={1.5}
          />
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex w-64 bg-sidebar border-r border-hairline flex-col justify-between shrink-0 z-20">
        {sidebarContent}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/40 z-40 lg:hidden"
            />

            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 left-0 w-64 bg-sidebar border-r border-hairline z-50 lg:hidden overflow-y-auto"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
