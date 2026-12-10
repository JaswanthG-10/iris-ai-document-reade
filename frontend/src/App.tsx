import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DocumentLibraryPage } from "./pages/DocumentLibraryPage";
import { DocumentDetailsPage } from "./pages/DocumentDetailsPage";
import { ChatPage } from "./pages/ChatPage";
import { PromptLibraryPage } from "./pages/PromptLibraryPage";
import { SettingsPage } from "./pages/SettingsPage";
import { Sidebar } from "./components/layout/Sidebar";
import { TopHeader } from "./components/layout/TopHeader";
import { CommandPalette } from "./components/ui/DesignSystem";
import { UploadModal } from "./components/documents/UploadModal";
import { AboutDeveloperModal } from "./components/ui/AboutDeveloperModal";
import { docApi } from "./services/api";
import type { Document, NavigationTab } from "./types";

const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavigationTab>("dashboard");
  const [authView, setAuthView] = useState<"login" | "register">("login");
  const [commandOpen, setCommandOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [aboutDeveloperOpen, setAboutDeveloperOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [activePrompt, setActivePrompt] = useState<string | undefined>(undefined);

  const fetchDocuments = async () => {
    try {
      const data = await docApi.list();
      setDocuments(data);
    } catch (err) {
      console.error("Failed fetching library documents:", err);
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchDocuments();
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <span className="w-7 h-7 border-2 border-hairline border-t-accent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return authView === "login" ? (
      <LoginPage onSwitchToRegister={() => setAuthView("register")} />
    ) : (
      <RegisterPage onSwitchToLogin={() => setAuthView("login")} />
    );
  }

  const handleSelectDoc = (id: number) => {
    setSelectedDocId(id);
  };

  const handleDeleteDoc = async (id: number) => {
    if (!confirm("Delete this document and its indexed passages?")) return;
    try {
      await docApi.delete(id);
      if (selectedDocId === id) setSelectedDocId(null);
      fetchDocuments();
    } catch (err) {
      alert("Failed deleting document: " + err);
    }
  };

  const handleSelectPrompt = (promptQuery: string) => {
    setActivePrompt(promptQuery);
    setActiveTab("chat");
  };

  const handleCommandAction = (action: string) => {
    if (action === "upload") {
      setUploadOpen(true);
    } else if (["dashboard", "library", "chat", "prompts", "settings"].includes(action)) {
      setActiveTab(action as NavigationTab);
      setSelectedDocId(null);
    }
  };

  const selectedDocument = documents.find((d) => d.id === selectedDocId);

  return (
    <div className="flex h-screen w-screen bg-canvas font-sans text-ink overflow-hidden relative">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setSelectedDocId(null);
        }}
        onOpenAboutDeveloper={() => setAboutDeveloperOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopHeader
          onOpenCommandPalette={() => setCommandOpen(true)}
          activeTab={activeTab}
          setActiveTab={(tab) => {
            setActiveTab(tab);
            setSelectedDocId(null);
          }}
          onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
        />

        <main className="flex-1 overflow-y-auto bg-canvas">
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedDocId ? `doc-${selectedDocId}` : activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="h-full"
            >
              {selectedDocument ? (
                <DocumentDetailsPage
                  document={selectedDocument}
                  onBack={() => setSelectedDocId(null)}
                  onOpenChatWithDoc={() => {
                    setSelectedDocId(null);
                    setActiveTab("chat");
                  }}
                />
              ) : activeTab === "dashboard" ? (
                <DashboardPage
                  onSelectDoc={handleSelectDoc}
                  onNavigateToLibrary={() => setActiveTab("library")}
                  onNavigateTab={(tab, query) => {
                    if (query) setActivePrompt(query);
                    setActiveTab(tab as NavigationTab);
                    setSelectedDocId(null);
                  }}
                  onUploadSuccess={fetchDocuments}
                />
              ) : activeTab === "library" ? (
                <DocumentLibraryPage
                  documents={documents}
                  loading={loadingDocs}
                  onOpenUpload={() => setUploadOpen(true)}
                  onSelectDoc={handleSelectDoc}
                  onDeleteDoc={handleDeleteDoc}
                />
              ) : activeTab === "chat" ? (
                <ChatPage initialPrompt={activePrompt} />
              ) : activeTab === "prompts" ? (
                <PromptLibraryPage onSelectPrompt={handleSelectPrompt} />
              ) : (
                <SettingsPage />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <CommandPalette
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        onSelectAction={handleCommandAction}
      />

      <AboutDeveloperModal
        isOpen={aboutDeveloperOpen}
        onClose={() => setAboutDeveloperOpen(false)}
      />

      {uploadOpen && (
        <UploadModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploadSuccess={() => {
            fetchDocuments();
            setUploadOpen(false);
          }}
        />
      )}
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </AuthProvider>
  );
}
