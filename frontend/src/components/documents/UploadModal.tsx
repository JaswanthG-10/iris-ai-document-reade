import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Upload,
  X,
  FileText,
  AlertCircle,
  CheckCircle2,
  Loader2,
  FolderPlus,
  RotateCcw
} from "lucide-react";
import { docApi } from "../../services/api";
import { useCollections } from "../../context/CollectionsContext";
import { useToast } from "../../context/ToastContext";
import { Button, FileTypeBadge } from "../ui/DesignSystem";

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadSuccess: () => void;
  defaultCollectionId?: string | null;
}

interface QueuedFile {
  id: string;
  file: File;
  docId?: number;
  stage: "Queued" | "Processing" | "Ready" | "Failed";
  statusLabel?: string;
  error?: string;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onUploadSuccess,
  defaultCollectionId = null
}) => {
  const { collections, assignDocToCollection } = useCollections();
  const { toast } = useToast();

  const [dragActive, setDragActive] = useState(false);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(defaultCollectionId || "");
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    setSelectedCollectionId(defaultCollectionId || "");
  }, [defaultCollectionId, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setQueue([]);
      setDragActive(false);
      setIsUploading(false);
      submittingRef.current = false;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isUploading) onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, isUploading, onClose]);

  if (!isOpen) return null;

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processItem = async (item: QueuedFile, useRetry = false): Promise<boolean> => {
    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id
          ? {
              ...q,
              stage: "Processing",
              statusLabel: useRetry ? "Retrying pipeline..." : "Uploading & indexing...",
              error: undefined
            }
          : q
      )
    );

    try {
      const resultDoc =
        useRetry && item.docId
          ? await docApi.retry(item.docId)
          : await docApi.upload(item.file);

      if (selectedCollectionId) {
        assignDocToCollection(resultDoc.id, selectedCollectionId);
      }

      if (resultDoc.status === "Ready") {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  docId: resultDoc.id,
                  stage: "Ready",
                  statusLabel: `Ready (${resultDoc.page_count} ${resultDoc.page_count === 1 ? "page" : "pages"})`,
                  error: undefined
                }
              : q
          )
        );
        return true;
      }

      const failedStage = resultDoc.jobs?.find((j) => j.status === "Failed")?.stage;
      const errText =
        resultDoc.error_message ||
        (failedStage ? `Processing failed at stage: ${failedStage}` : `Document status: ${resultDoc.status}`);

      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                docId: resultDoc.id,
                stage: "Failed",
                statusLabel: failedStage ? `Failed (${failedStage})` : "Failed",
                error: errText
              }
            : q
        )
      );
      return false;
    } catch (err: any) {
      const message = err?.message || "Upload failed. Check file format, size, and server status.";
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, stage: "Failed", statusLabel: "Failed", error: message }
            : q
        )
      );
      return false;
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || isUploading || submittingRef.current) return;

    submittingRef.current = true;
    const rawFiles = Array.from(fileList);
    // Deduplicate within the dropped batch by filename + size
    const seenKeys = new Set<string>();
    const uniqueFiles = rawFiles.filter((f) => {
      const key = `${f.name}:${f.size}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    const initialQueue: QueuedFile[] = uniqueFiles.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      stage: "Queued",
      statusLabel: "Queued"
    }));

    setQueue(initialQueue);
    setIsUploading(true);

    let successCount = 0;
    let savedAnyRecord = false;

    for (const item of initialQueue) {
      const ok = await processItem(item, false);
      if (ok) successCount += 1;
      savedAnyRecord = true;
    }

    setIsUploading(false);
    submittingRef.current = false;

    if (savedAnyRecord) {
      onUploadSuccess();
    }

    if (successCount === initialQueue.length) {
      toast({
        variant: "success",
        title: `${successCount} ${successCount === 1 ? "document" : "documents"} indexed`,
        description: "Extraction, chunking, and vector indexing completed."
      });
    } else if (successCount > 0) {
      toast({
        variant: "info",
        title: `${successCount} of ${initialQueue.length} documents ready`,
        description: "Some documents failed processing. Inspect errors below."
      });
    } else {
      toast({
        variant: "error",
        title: "Document processing failed",
        description: "Review the error details below and retry when ready."
      });
    }
  };

  const handleRetryItem = async (item: QueuedFile) => {
    if (isUploading || submittingRef.current) return;
    submittingRef.current = true;
    setIsUploading(true);
    const ok = await processItem(item, Boolean(item.docId));
    setIsUploading(false);
    submittingRef.current = false;
    onUploadSuccess();
    if (ok) {
      toast({ variant: "success", title: "Document processed", description: item.file.name });
    } else {
      toast({ variant: "error", title: "Retry failed", description: item.file.name });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    handleFiles(e.target.files);
    if (e.target) e.target.value = "";
  };

  const formatBytes = (bytes: number) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  const allDone = queue.length > 0 && !isUploading;
  const hasFailures = queue.some((q) => q.stage === "Failed");

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto font-sans"
        onClick={() => !isUploading && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-dialog-title"
          className="w-full max-w-xl bg-surface border border-hairline rounded-xl relative overflow-hidden flex flex-col max-h-[90vh] shadow-[var(--shadow-popover)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
            <div>
              <h2 id="upload-dialog-title" className="text-base font-semibold text-ink">
                Upload documents
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Supported formats: PDF (with OCR), DOCX, and TXT up to 20 MB per file
              </p>
            </div>
            <button
              type="button"
              onClick={() => !isUploading && onClose()}
              disabled={isUploading}
              aria-label="Close upload dialog"
              className="h-8 w-8 flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised rounded-lg transition-colors disabled:opacity-40"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-canvas border border-hairline">
              <label
                htmlFor="upload-collection-select"
                className="text-xs font-medium text-ink-secondary flex items-center gap-2"
              >
                <FolderPlus className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                <span>Assign to collection</span>
              </label>
              <select
                id="upload-collection-select"
                value={selectedCollectionId}
                disabled={isUploading}
                onChange={(e) => setSelectedCollectionId(e.target.value)}
                className="h-8 px-2.5 rounded-md bg-surface border border-hairline text-xs text-ink focus:outline-none focus:border-accent disabled:opacity-60"
              >
                <option value="">Unassigned</option>
                {collections.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.name}
                  </option>
                ))}
              </select>
            </div>

            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center transition-colors duration-150 ${
                isUploading
                  ? "border-hairline bg-canvas/50 cursor-not-allowed opacity-70"
                  : dragActive
                    ? "border-accent bg-accent-soft cursor-pointer"
                    : "border-[var(--border-strong)] bg-canvas hover:bg-raised/50 cursor-pointer"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                disabled={isUploading}
                className="hidden"
                accept=".pdf,.docx,.txt"
                onChange={handleChange}
              />

              <div className="w-10 h-10 rounded-lg bg-surface border border-hairline text-accent flex items-center justify-center mb-3 shadow-[var(--shadow-card)]">
                <Upload className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <p className="text-sm font-medium text-ink">
                Drop files here, or <span className="text-accent">browse from computer</span>
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Files are extracted, chunked, embedded, and indexed in ChromaDB
              </p>
            </div>

            {queue.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-secondary flex items-center justify-between">
                  <span>Upload queue ({queue.length})</span>
                  {isUploading && (
                    <span className="text-[11px] font-mono text-accent">Running backend pipeline...</span>
                  )}
                </div>

                <div className="divide-y divide-hairline border border-hairline rounded-lg bg-canvas overflow-hidden">
                  {queue.map((item) => {
                    const ext = item.file.name.split(".").pop() || "file";
                    const progressMap: Record<QueuedFile["stage"], number> = {
                      Queued: 10,
                      Processing: 55,
                      Ready: 100,
                      Failed: 100
                    };

                    return (
                      <div key={item.id} className="p-3 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileTypeBadge fileType={ext} />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-ink truncate">
                                {item.file.name}
                              </p>
                              <p className="text-[11px] font-mono text-ink-muted tabular-nums">
                                {formatBytes(item.file.size)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-xs font-medium">
                            {item.stage === "Ready" ? (
                              <span className="inline-flex items-center gap-1 text-[var(--positive)]">
                                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                {item.statusLabel || "Ready"}
                              </span>
                            ) : item.stage === "Failed" ? (
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-[var(--danger)]">
                                  <AlertCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  {item.statusLabel || "Failed"}
                                </span>
                                <button
                                  type="button"
                                  disabled={isUploading}
                                  onClick={() => handleRetryItem(item)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface border border-hairline hover:border-accent text-[11px] text-ink disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3 h-3" strokeWidth={1.5} />
                                  <span>Retry</span>
                                </button>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-accent">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                                {item.statusLabel || item.stage}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="w-full h-1 bg-raised rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.stage === "Failed"
                                ? "bg-[var(--danger)]"
                                : item.stage === "Ready"
                                  ? "bg-[var(--positive)]"
                                  : "bg-accent"
                            }`}
                            style={{ width: `${progressMap[item.stage]}%` }}
                          />
                        </div>

                        {item.error && (
                          <p className="text-[11px] text-[var(--danger)] leading-snug">
                            {item.error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="px-6 py-3.5 border-t border-hairline bg-canvas/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
              <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Private to your workspace</span>
            </div>

            <div className="flex items-center gap-2">
              {allDone && hasFailures && (
                <Button variant="secondary" size="sm" onClick={() => setQueue([])}>
                  Clear queue
                </Button>
              )}
              <Button
                variant={allDone ? "primary" : "secondary"}
                size="sm"
                disabled={isUploading}
                onClick={onClose}
              >
                {allDone ? "Done" : "Cancel"}
              </Button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
