import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider, useToast } from "./context/ToastContext";
import { CollectionsProvider } from "./context/CollectionsContext";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DocumentLibraryPage } from "./pages/DocumentLibraryPage";
import { DocumentDetailsPage } from "./pages/DocumentDetailsPage";
import { ChatPage } from "./pages/ChatPage";
import { SearchPage } from "./pages/SearchPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { Sidebar } from "./components/layout/Sidebar";
import { TopHeader } from "./components/layout/TopHeader";
import { CommandPalette } from "./components/ui/DesignSystem";
import { ConfirmModal } from "./components/ui/ConfirmModal";
import { UploadModal } from "./components/documents/UploadModal";
import { AboutDeveloperModal } from "./components/ui/AboutDeveloperModal";
import { docApi } from "./services/api";
import type { Document, NavigationTab } from "./types";

const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<NavigationTab>("dashboard");
  const [authView, setAuthView] = useState<"login" | "register">("login");
  const [commandOpen, setCommandOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadDefaultCollection, setUploadDefaultCollection] = useState<string | null>(null);
  const [aboutDeveloperOpen, setAboutDeveloperOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);

  const [activePrompt, setActivePrompt] = useState<string | undefined>(undefined);
  const [scopedChatDocIds, setScopedChatDocIds] = useState<number[] | undefined>(undefined);
  const [collectionsSubTab, setCollectionsSubTab] = useState<"collections" | "summarize" | "compare" | "workflows">("collections");

  const [deleteTargetDoc, setDeleteTargetDoc] = useState<Document | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const fetchDocuments = useCallback(async () => {
    setDocsError(null);
    try {
      const data = await docApi.list();
      setDocuments(data);

      // Enrich page counts in background for documents that don't have page_count in list response
      const missingDetails = data.filter((d) => !d.page_count).slice(0, 20);
      if (missingDetails.length > 0) {
        Promise.all(
          missingDetails.map((d) => docApi.getById(d.id).catch(() => null))
        ).then((details) => {
          const map = new Map<number, Document>();
          for (const det of details) {
            if (det) map.set(det.id, det);
          }
          if (map.size > 0) {
            setDocuments((prev) =>
              prev.map((item) => (map.has(item.id) ? { ...item, ...map.get(item.id)! } : item))
            );
          }
        });
      }
    } catch (err: any) {
      console.error("Failed fetching library documents:", err);
      setDocsError(err?.message || "Unable to load documents from the workspace API.");
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      setLoadingDocs(true);
      fetchDocuments();
    } else {
      setDocuments([]);
      setSelectedDocId(null);
    }
  }, [isAuthenticated, fetchDocuments]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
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

  const handleRequestDeleteDoc = (id: number) => {
    const target = documents.find((d) => d.id === id);
    if (target) setDeleteTargetDoc(target);
  };

  const handleConfirmDeleteDoc = async () => {
    if (!deleteTargetDoc) return;
    setDeletingDoc(true);
    try {
      await docApi.delete(deleteTargetDoc.id);
      if (selectedDocId === deleteTargetDoc.id) setSelectedDocId(null);
      toast({
        variant: "info",
        title: "Document deleted",
        description: `${deleteTargetDoc.display_name} and its vector chunks were removed.`
      });
      setDeleteTargetDoc(null);
      fetchDocuments();
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Delete failed",
        description: err?.message || "Could not delete document."
      });
    } finally {
      setDeletingDoc(false);
    }
  };

  const handleNavigateToChat = (query?: string, docIds?: number[]) => {
    setActivePrompt(query);
    setScopedChatDocIds(docIds);
    setSelectedDocId(null);
    setActiveTab("chat");
  };

  const handleOpenUploadModal = (defaultColId?: string) => {
    setUploadDefaultCollection(defaultColId || null);
    setUploadOpen(true);
  };

  const handleCommandAction = (action: string) => {
    if (action === "upload") {
      handleOpenUploadModal();
    } else if (
      ["dashboard", "library", "chat", "search", "collections", "settings"].includes(action)
    ) {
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
          if (tab === "collections") setCollectionsSubTab("collections");
          setActiveTab(tab);
          setSelectedDocId(null);
        }}
        onOpenHelpSupport={() => setAboutDeveloperOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        documentCount={documents.length}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopHeader
          onOpenCommandPalette={() => setCommandOpen(true)}
          onOpenUpload={() => handleOpenUploadModal()}
          activeTab={activeTab}
          documentTitle={selectedDocument?.display_name}
          onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
          documents={documents}
          onSelectDoc={handleSelectDoc}
          onOpenSettings={() => {
            setActiveTab("settings");
            setSelectedDocId(null);
          }}
        />

        <main className="flex-1 overflow-y-auto bg-canvas">
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedDocId ? `doc-${selectedDocId}` : activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="h-full"
            >
              {selectedDocument ? (
                <DocumentDetailsPage
                  document={selectedDocument}
                  onBack={() => setSelectedDocId(null)}
                  onOpenChatWithDoc={(docId, query) => handleNavigateToChat(query, [docId])}
                  onDeleteDoc={handleRequestDeleteDoc}
                  onDocumentUpdated={fetchDocuments}
                />
              ) : activeTab === "dashboard" ? (
                <DashboardPage
                  documents={documents}
                  loadingDocs={loadingDocs}
                  docsError={docsError}
                  onRetryDocs={fetchDocuments}
                  onOpenUpload={() => handleOpenUploadModal()}
                  onSelectDoc={handleSelectDoc}
                  onDeleteDoc={handleRequestDeleteDoc}
                  onOpenSummaries={() => {
                    setCollectionsSubTab("summarize");
                    setSelectedDocId(null);
                    setActiveTab("collections");
                  }}
                  onNavigateTab={(tab, query) => {
                    if (tab === "chat") {
                      handleNavigateToChat(query);
                    } else {
                      if (tab === "collections") setCollectionsSubTab("collections");
                      setActiveTab(tab);
                      setSelectedDocId(null);
                    }
                  }}
                />
              ) : activeTab === "library" ? (
                <DocumentLibraryPage
                  documents={documents}
                  loading={loadingDocs}
                  error={docsError}
                  onRetry={fetchDocuments}
                  onOpenUpload={() => handleOpenUploadModal()}
                  onSelectDoc={handleSelectDoc}
                  onDeleteDoc={handleRequestDeleteDoc}
                />
              ) : activeTab === "chat" ? (
                <ChatPage
                  initialPrompt={activePrompt}
                  initialSelectedDocIds={scopedChatDocIds}
                  onConsumeInitialPrompt={() => setActivePrompt(undefined)}
                  onSelectDoc={handleSelectDoc}
                />
              ) : activeTab === "search" ? (
                <SearchPage
                  documents={documents}
                  onSelectDoc={handleSelectDoc}
                  onOpenChatWithQuery={(q, ids) => handleNavigateToChat(q, ids)}
                />
              ) : activeTab === "collections" ? (
                <CollectionsPage
                  documents={documents}
                  initialSubTab={collectionsSubTab}
                  onSelectDoc={handleSelectDoc}
                  onOpenUpload={(colId) => handleOpenUploadModal(colId)}
                  onSelectPrompt={(q, ids) => handleNavigateToChat(q, ids)}
                />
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
        documents={documents}
        onSelectDoc={handleSelectDoc}
      />

      <AboutDeveloperModal
        isOpen={aboutDeveloperOpen}
        onClose={() => setAboutDeveloperOpen(false)}
      />

      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultCollectionId={uploadDefaultCollection}
        onUploadSuccess={() => {
          fetchDocuments();
        }}
      />

      <ConfirmModal
        isOpen={!!deleteTargetDoc}
        title="Delete document"
        description={`Permanently delete "${deleteTargetDoc?.display_name}" and remove all indexed chunks from ChromaDB?`}
        confirmLabel="Delete document"
        isLoading={deletingDoc}
        onConfirm={handleConfirmDeleteDoc}
        onCancel={() => setDeleteTargetDoc(null)}
      />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ToastProvider>
          <CollectionsProvider>
            <AppContent />
          </CollectionsProvider>
        </ToastProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
