import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  FolderOpen,
  MessageSquare,
  SlidersHorizontal,
  Settings,
  Code2,
  X
} from "lucide-react";
import { IrisMark } from "../ui/DesignSystem";
import type { NavigationTab } from "../../types";

interface SidebarProps {
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  onOpenAboutDeveloper?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  onOpenAboutDeveloper,
  mobileOpen = false,
  onCloseMobile
}) => {
  const navItems = [
    { id: "dashboard" as NavigationTab, label: "Overview", icon: LayoutDashboard },
    { id: "library" as NavigationTab, label: "Document library", icon: FolderOpen },
    { id: "chat" as NavigationTab, label: "Chat console", icon: MessageSquare },
    { id: "prompts" as NavigationTab, label: "Analysis views", icon: SlidersHorizontal },
    { id: "settings" as NavigationTab, label: "Settings", icon: Settings }
  ];

  const handleSelectTab = (tab: NavigationTab) => {
    setActiveTab(tab);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full p-4 text-ink font-sans select-none">
      <div>
        {/* Brand Row */}
        <div className="flex items-center justify-between px-2 py-2">
          <div
            onClick={() => handleSelectTab("dashboard")}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-raised border border-hairline text-accent flex items-center justify-center shrink-0">
              <IrisMark className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-semibold tracking-tight text-ink leading-tight">
                Iris AI
              </div>
              <p className="text-xs text-ink-muted leading-tight">Document workspace</p>
            </div>
          </div>

          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="lg:hidden text-ink-muted hover:text-ink p-1.5 rounded-lg hover:bg-raised transition-colors duration-150"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          )}
        </div>

        {/* Navigation Section */}
        <div className="mt-6">
          <div className="px-2.5 mb-2 text-xs font-medium text-ink-muted">
            Workspace
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  className={`w-full h-9 flex items-center gap-2.5 px-2.5 rounded-lg text-sm relative transition-[background-color,color] duration-150 ease-editorial ${
                    isActive
                      ? "bg-raised text-ink font-medium border border-hairline shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      : "text-ink-secondary hover:text-ink hover:bg-raised/60 border border-transparent font-normal"
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-accent"
                    />
                  )}
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    <Icon
                      className={`w-4 h-4 ${isActive ? "text-accent-ink" : "text-ink-muted"}`}
                      strokeWidth={1.5}
                    />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer Action */}
      <div className="pt-4 border-t border-hairline">
        {onOpenAboutDeveloper && (
          <button
            onClick={() => {
              onOpenAboutDeveloper();
              if (onCloseMobile) onCloseMobile();
            }}
            className="w-full h-9 px-2.5 rounded-lg bg-surface border border-hairline hover:border-[var(--border-strong)] hover:bg-raised text-ink-secondary hover:text-ink text-xs font-medium flex items-center gap-2.5 transition-[background-color,border-color,color] duration-150 ease-editorial"
          >
            <Code2 className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} />
            <span>System specifications</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex w-64 bg-deepest border-r border-hairline flex-col justify-between shrink-0 z-20">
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
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-40 lg:hidden"
            />

            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 left-0 w-64 bg-deepest border-r border-hairline z-50 lg:hidden overflow-y-auto"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
