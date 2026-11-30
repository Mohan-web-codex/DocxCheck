'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import {
  UploadCloud,
  FileText,
  ShieldCheck,
  Trash2,
  Download,
  ArrowRight,
  Loader2,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const LibraryClient: React.FC = () => {
  const { documents, documentsLoading, authStatus, quotas, refreshDocuments, refreshQuotas } = useWorkspace();
  const [uploadingFiles, setUploadingFiles] = useState<Array<{ name: string; progress: number; stage: string; error?: string }>>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setActionError(null);
    setUploadingFiles(files.map((f) => ({ name: f.name, progress: 5, stage: 'uploading' })));

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const res = await api.documents.uploadFile(file, (pct) => {
          setUploadingFiles((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, progress: pct } : item))
          );
        });

        await api.jobs.pollUntilComplete(res.job.id, 800, 45, (job) => {
          setUploadingFiles((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, stage: `processing (${job.stage || job.status})` } : item
            )
          );
        });

        setUploadingFiles((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, stage: 'completed', progress: 100 } : item))
        );
        await Promise.all([refreshDocuments(), refreshQuotas()]);
      } catch (err) {
        setUploadingFiles((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, error: err instanceof Error ? err.message : 'Upload failed', stage: 'failed' } : item
          )
        );
      }
    }
  };

  const handleDelete = async (docId: string) => {
    setDeletingId(docId);
    setActionError(null);
    try {
      await api.documents.delete(docId);
      await refreshDocuments();
      await refreshQuotas();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = async (docId: string) => {
    setActionError(null);
    try {
      const { downloadUrl } = await api.documents.getDownloadUrl(docId);
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to generate download link.');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-canvas">
      {/* Header */}
      <div className="bg-surface border-b border-border-default px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-heading font-bold text-text-main tracking-tight">
              Document Library &amp; Quarantine
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-mint/30 text-text-main font-medium border border-mint tabular-nums">
              {documents.length} {documents.length === 1 ? 'Document' : 'Documents'}
            </span>
          </div>
          <p className="text-xs text-text-muted mt-0.5">
            Workspace-isolated documents verified by magic bytes, SHA-256 fingerprint, and chunk index.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/workspace"
            className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white hover:bg-primary-hover text-xs font-semibold rounded-xl shadow-xs transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Open in Ask Doc</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-6 space-y-6 max-w-6xl w-full mx-auto">
        {actionError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-danger shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Live Dropzone */}
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) handleUpload(e.dataTransfer.files);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className="bg-surface border-2 border-dashed border-border-default hover:border-primary/60 transition-colors rounded-[22px] p-8 text-center space-y-3 cursor-pointer"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                handleUpload(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
            <UploadCloud className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-heading font-semibold text-text-main">
              Drag &amp; Drop PDF, DOCX, or TXT files
            </h2>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              Remaining today: {quotas?.remaining?.uploads ?? '-'} / {quotas?.policy?.maxUploadsPerDay ?? '-'} uploads
            </p>
          </div>
          <div className="flex items-center justify-center gap-4 text-[11px] text-text-muted pt-1">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-success" />
              Max {Math.round((quotas?.policy?.maxBytesPerFile || 10 * 1024 * 1024) / (1024 * 1024))} MB / File
            </span>
            <span>&bull;</span>
            <span>RLS Tenant Isolation</span>
          </div>
        </div>

        {/* Active Uploads */}
        {uploadingFiles.length > 0 && (
          <div className="space-y-2">
            {uploadingFiles.map((u, idx) => (
              <div key={idx} className="p-3 bg-surface border border-border-default rounded-xl flex items-center justify-between text-xs">
                <span className="font-medium text-text-main truncate max-w-xs">{u.name}</span>
                {u.error ? (
                  <span className="text-danger">{u.error}</span>
                ) : (
                  <span className="font-mono text-primary tabular-nums">
                    {u.stage} ({u.progress}%)
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Documents Table / List */}
        {authStatus === 'loading' || documentsLoading ? (
          <div className="space-y-3" aria-label="Loading library documents">
            <div className="h-16 rounded-xl bg-surface-subtle animate-pulse" />
            <div className="h-16 rounded-xl bg-surface-subtle animate-pulse" />
          </div>
        ) : documents.length === 0 ? (
          <div className="p-10 text-center bg-surface border border-border-default rounded-[22px] text-xs text-text-muted">
            No documents in this workspace yet. Upload a PDF, DOCX, or TXT file above to get started.
          </div>
        ) : (
          <div className="bg-surface border border-border-default rounded-[22px] overflow-hidden shadow-xs">
            <div className="divide-y divide-border-subtle">
              {documents.map((doc) => (
                <div key={doc.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-xl bg-surface-subtle text-primary shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-heading font-semibold text-text-main truncate">
                        {doc.title}
                      </div>
                      <div className="text-[11px] text-text-muted font-mono flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="uppercase">{doc.fileType}</span>
                        <span>&middot;</span>
                        <span>{doc.currentVersion?.pageCount || 1} pages</span>
                        {doc.currentVersion?.sha256 && (
                          <>
                            <span>&middot;</span>
                            <span>SHA256: {doc.currentVersion.sha256.slice(0, 10)}...</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/workspace?doc=${doc.id}`}
                      className="px-3 py-1.5 rounded-lg bg-primary-soft text-primary hover:bg-primary hover:text-white text-xs font-semibold transition-colors"
                    >
                      Ask Doc
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDownload(doc.id)}
                      className="p-2 rounded-lg border border-border-default text-text-muted hover:text-text-main hover:bg-surface-subtle"
                      title="Download Original"
                      aria-label={`Download ${doc.title}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === doc.id}
                      onClick={() => handleDelete(doc.id)}
                      className="p-2 rounded-lg border border-border-default text-text-muted hover:text-danger hover:bg-red-50 disabled:opacity-50"
                      title="Delete Document"
                      aria-label={`Delete ${doc.title}`}
                    >
                      {deletingId === doc.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
