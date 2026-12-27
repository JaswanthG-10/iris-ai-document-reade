import React, { Suspense, lazy, useState, useEffect, useCallback, useMemo } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider, useToast } from "./context/ToastContext";
import { CollectionsProvider } from "./context/CollectionsContext";
import { LoginPage } from "./pages/LoginPage";
import { CommandPalette } from "./components/ui/DesignSystem";
import { docApi } from "./services/api";
import type { Document, NavigationTab } from "./types";

const RegisterPage = lazy(() => import("./pages/RegisterPage").then((m) => ({ default: m.RegisterPage })));
const DashboardPage = lazy(() => import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const DocumentLibraryPage = lazy(() => import("./pages/DocumentLibraryPage").then((m) => ({ default: m.DocumentLibraryPage })));
const DocumentDetailsPage = lazy(() => import("./pages/DocumentDetailsPage").then((m) => ({ default: m.DocumentDetailsPage })));
const ChatPage = lazy(() => import("./pages/ChatPage").then((m) => ({ default: m.ChatPage })));
const AgentsWorkspacePage = lazy(() =>
  import("./pages/AgentsWorkspacePage").then((m) => ({ default: m.AgentsWorkspacePage }))
);
const SearchPage = lazy(() => import("./pages/SearchPage").then((m) => ({ default: m.SearchPage })));
const CollectionsPage = lazy(() => import("./pages/CollectionsPage").then((m) => ({ default: m.CollectionsPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const Sidebar = lazy(() => import("./components/layout/Sidebar").then((m) => ({ default: m.Sidebar })));
const TopHeader = lazy(() => import("./components/layout/TopHeader").then((m) => ({ default: m.TopHeader })));
const ConfirmModal = lazy(() => import("./components/ui/ConfirmModal").then((m) => ({ default: m.ConfirmModal })));
const UploadModal = lazy(() => import("./components/documents/UploadModal").then((m) => ({ default: m.UploadModal })));
const AboutDeveloperModal = lazy(() => import("./components/ui/AboutDeveloperModal").then((m) => ({ default: m.AboutDeveloperModal })));

const PageLoader: React.FC = () => (
  <div className="min-h-[320px] flex items-center justify-center p-8">
    <span className="w-6 h-6 border-2 border-hairline border-t-accent rounded-full animate-spin" />
  </div>
);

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

  const fetchDocuments = useCallback(async (forceRefresh = false) => {
    setDocsError(null);
    try {
      const data = await docApi.list(undefined, undefined, forceRefresh);
      setDocuments(data);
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

  const handleSelectDoc = useCallback((id: number) => {
    setSelectedDocId(id);
  }, []);

  const handleRequestDeleteDoc = useCallback(
    (id: number) => {
      const target = documents.find((d) => d.id === id);
      if (target) setDeleteTargetDoc(target);
    },
    [documents]
  );

  const handleConfirmDeleteDoc = useCallback(async () => {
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
      fetchDocuments(true);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Delete failed",
        description: err?.message || "Could not delete document."
      });
    } finally {
      setDeletingDoc(false);
    }
  }, [deleteTargetDoc, selectedDocId, toast, fetchDocuments]);

  const handleNavigateToChat = useCallback((query?: string, docIds?: number[]) => {
    setActivePrompt(query);
    setScopedChatDocIds(docIds);
    setSelectedDocId(null);
    setActiveTab("chat");
  }, []);

  const handleOpenUploadModal = useCallback((defaultColId?: string) => {
    setUploadDefaultCollection(defaultColId || null);
    setUploadOpen(true);
  }, []);

  const handleCommandAction = useCallback(
    (action: string) => {
      if (action === "upload") {
        handleOpenUploadModal();
      } else if (
        ["dashboard", "library", "agents", "chat", "search", "collections", "settings"].includes(action)
      ) {
        setActiveTab(action as NavigationTab);
        setSelectedDocId(null);
      }
    },
    [handleOpenUploadModal]
  );

  const selectedDocument = useMemo(
    () => documents.find((d) => d.id === selectedDocId),
    [documents, selectedDocId]
  );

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
      <Suspense fallback={<PageLoader />}>
        <RegisterPage onSwitchToLogin={() => setAuthView("login")} />
      </Suspense>
    );
  }

  return (
    <div className="flex h-screen w-screen bg-canvas font-sans text-ink overflow-hidden relative">
      <Suspense fallback={<aside className="hidden lg:flex w-[224px] bg-sidebar border-r border-hairline shrink-0" />}>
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
      </Suspense>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Suspense fallback={<header className="h-[58px] bg-surface border-b border-hairline shrink-0" />}>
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
        </Suspense>

        <main className="flex-1 overflow-y-auto bg-canvas">
          <Suspense fallback={<PageLoader />}>
            <div key={selectedDocId ? `doc-${selectedDocId}` : activeTab} className="h-full">
              {selectedDocument ? (
                <DocumentDetailsPage
                  document={selectedDocument}
                  onBack={() => setSelectedDocId(null)}
                  onOpenChatWithDoc={(docId, query) => handleNavigateToChat(query, [docId])}
                  onDeleteDoc={handleRequestDeleteDoc}
                  onDocumentUpdated={() => fetchDocuments(true)}
                />
              ) : activeTab === "dashboard" ? (
                <DashboardPage
                  documents={documents}
                  loadingDocs={loadingDocs}
                  docsError={docsError}
                  onRetryDocs={() => fetchDocuments(true)}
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
                  onRetry={() => fetchDocuments(true)}
                  onOpenUpload={() => handleOpenUploadModal()}
                  onSelectDoc={handleSelectDoc}
                  onDeleteDoc={handleRequestDeleteDoc}
                />
              ) : activeTab === "agents" ? (
                <AgentsWorkspacePage
                  documents={documents}
                  onOpenUpload={() => handleOpenUploadModal()}
                  onSelectDoc={handleSelectDoc}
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
            </div>
          </Suspense>
        </main>
      </div>

      <Suspense fallback={null}>
        {commandOpen && (
          <CommandPalette
            isOpen={commandOpen}
            onClose={() => setCommandOpen(false)}
            onSelectAction={handleCommandAction}
            documents={documents}
            onSelectDoc={handleSelectDoc}
          />
        )}

        {aboutDeveloperOpen && (
          <AboutDeveloperModal
            isOpen={aboutDeveloperOpen}
            onClose={() => setAboutDeveloperOpen(false)}
          />
        )}

        {uploadOpen && (
          <UploadModal
            isOpen={uploadOpen}
            onClose={() => setUploadOpen(false)}
            defaultCollectionId={uploadDefaultCollection}
            onUploadSuccess={() => {
              fetchDocuments(true);
            }}
          />
        )}

        {deleteTargetDoc && (
          <ConfirmModal
            isOpen={!!deleteTargetDoc}
            title="Delete document"
            description={`Permanently delete "${deleteTargetDoc?.display_name}" and remove all indexed chunks from ChromaDB?`}
            confirmLabel="Delete document"
            isLoading={deletingDoc}
            onConfirm={handleConfirmDeleteDoc}
            onCancel={() => setDeleteTargetDoc(null)}
          />
        )}
      </Suspense>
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
