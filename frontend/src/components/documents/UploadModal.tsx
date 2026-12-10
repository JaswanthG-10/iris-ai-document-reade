import React, { useState, useRef } from "react";
import { Upload, X, FileText, AlertCircle, CheckCircle2 } from "lucide-react";
import { docApi } from "../../services/api";
import { Button } from "../ui/DesignSystem";

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadSuccess: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onUploadSuccess
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      await processUpload(e.dataTransfer.files[0]);
    }
  };

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      await processUpload(e.target.files[0]);
    }
  };

  const processUpload = async (file: File) => {
    setFileName(file.name);
    setFileSize(file.size);
    setUploading(true);
    setUploadStatus("idle");
    setErrorMsg("");

    try {
      await docApi.upload(file);
      onUploadSuccess();
      setUploadStatus("success");
    } catch (err: any) {
      setUploadStatus("error");
      setErrorMsg(err.message || "Failed uploading file. Check configuration.");
    } finally {
      setUploading(false);
    }
  };

  const handleClose = () => {
    setUploadStatus("idle");
    setUploading(false);
    setErrorMsg("");
    onClose();
  };

  const handleFinished = () => {
    onUploadSuccess();
    handleClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 overflow-y-auto font-sans"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-surface border border-hairline rounded-2xl relative overflow-hidden flex flex-col min-h-[320px] max-h-[90vh] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <div>
            <h2 className="text-base font-medium text-ink">Upload document</h2>
            <p className="text-xs text-ink-muted">PDF, DOCX, TXT, PNG, or JPG up to 20 MB</p>
          </div>
          <button
            onClick={handleClose}
            aria-label="Close upload dialog"
            className="h-8 w-8 flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised rounded-lg transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 p-6 flex flex-col justify-center">
          {uploadStatus === "idle" && (
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => !uploading && fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors duration-150 ${
                dragActive
                  ? "border-accent bg-accent-soft"
                  : "border-[var(--border-strong)] bg-canvas hover:bg-raised/40"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
                onChange={handleChange}
              />
              {uploading ? (
                <div className="flex flex-col items-center gap-3">
                  <span className="w-7 h-7 border-2 border-hairline border-t-accent rounded-full animate-spin" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-ink">Uploading and indexing {fileName}</p>
                    <p className="text-xs text-ink-muted font-mono tabular-nums">
                      {(fileSize / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="w-11 h-11 rounded-xl bg-raised border border-hairline text-ink-secondary flex items-center justify-center mb-4">
                    <Upload className="w-5 h-5" strokeWidth={1.5} />
                  </div>
                  <p className="text-sm text-ink font-medium mb-1">
                    Drop a file here, or click to browse
                  </p>
                  <p className="text-xs text-ink-muted">
                    Text is extracted, chunked, and indexed for citation lookup
                  </p>
                </>
              )}
            </div>
          )}

          {uploadStatus === "success" && (
            <div className="flex flex-col items-center text-center py-4 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-[var(--positive-soft)] text-[var(--positive)] border border-[var(--positive)]/20 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="space-y-1 max-w-sm">
                <h3 className="text-base font-medium text-ink">Document uploaded</h3>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  <span className="text-ink font-medium inline-flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 inline" strokeWidth={1.5} />
                    {fileName}
                  </span>{" "}
                  has been added to your workspace index ({(fileSize / 1024).toFixed(0)} KB).
                </p>
              </div>
              <Button onClick={handleFinished} size="md">
                Done
              </Button>
            </div>
          )}

          {uploadStatus === "error" && (
            <div className="flex flex-col items-center text-center py-4 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger)]/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="space-y-1 max-w-sm">
                <h3 className="text-base font-medium text-ink">Upload failed</h3>
                <p className="text-xs text-[var(--danger)]">{errorMsg}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setUploadStatus("idle")}>
                  Try again
                </Button>
                <Button variant="danger" size="sm" onClick={handleClose}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
