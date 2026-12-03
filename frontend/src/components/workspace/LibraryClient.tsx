'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Download,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Languages,
  Loader2,
  MessageSquare,
  PenTool,
  ScanText,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const LibraryClient: React.FC = () => {
  const {
    documents,
    documentsLoading,
    authStatus,
    quotas,
    refreshDocuments,
    refreshQuotas,
    openUpgradeModal,
  } = useWorkspace();

  const [uploadingFiles, setUploadingFiles] = useState<
    Array<{ name: string; progress: number; stage: string; error?: string }>
  >([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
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
            idx === i
              ? { ...item, error: err instanceof Error ? err.message : 'Upload failed', stage: 'failed' }
              : item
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
      await Promise.all([refreshDocuments(), refreshQuotas()]);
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

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const matchesSearch =
        !searchQuery.trim() ||
        doc.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
      const ft = (doc.fileType || '').toLowerCase();
      const matchesType =
        typeFilter === 'all' ||
        (typeFilter === 'pdf' && ft.includes('pdf')) ||
        (typeFilter === 'docx' && ft.includes('doc')) ||
        (typeFilter === 'tabular' && (ft.includes('xls') || ft.includes('csv'))) ||
        (typeFilter === 'other' && !ft.includes('pdf') && !ft.includes('doc') && !ft.includes('xls') && !ft.includes('csv'));
      return matchesSearch && matchesType;
    });
  }, [documents, searchQuery, typeFilter]);

  const maxMb = Math.round((quotas?.policy?.maxBytesPerFile || 10 * 1024 * 1024) / (1024 * 1024));
  const uploadsUsed = quotas?.usage?.uploadsToday ?? documents.length;
  const uploadsLimit = quotas?.policy?.maxUploadsPerDay ?? 3;

  return (
    <div className="p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6 pb-12">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-display font-semibold text-[#171614] tracking-tight">
              My Documents
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-[#EEF7F2] border border-[#B8DFCA] text-xs font-mono font-semibold text-[#1A6B4A] tabular-nums">
              {documents.length} {documents.length === 1 ? 'File' : 'Files'}
            </span>
          </div>
          <p className="text-xs text-[#525049] mt-1">
            Isolated workspace storage with magic-byte validation, SHA-256 verification, and Auto-OCR indexing.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {quotas?.isAnonymous && (
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="px-4 py-2 rounded-full bg-[#F4F2EC] hover:bg-[#EAE6DC] border border-[#E2DFD6] text-xs font-mono font-semibold text-[#171614] tabular-nums"
            >
              Uploads: {uploadsUsed}/{uploadsLimit}
            </button>
          )}
          <Link
            href="/workspace"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#171614] hover:bg-black text-white text-xs font-semibold rounded-full transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Open Ask Doc</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-[#FFF0ED] border border-[#FF5A45]/30 text-xs text-[#C63623] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Drag & Drop Intake Strip */}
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
        className="editorial-card border-2 border-dashed border-[#D6D3CB] hover:border-[#FF5A45] transition-colors p-6 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.xlsx,.csv,.md,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              handleUpload(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="flex items-center gap-4 text-left">
          <div className="w-11 h-11 rounded-2xl bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center shrink-0">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-heading font-bold text-[#1B1B1B]">
              Drop PDF, DOCX, XLSX, CSV, TXT, or scanned images to index
            </h2>
            <p className="text-xs text-[#5C5B56] mt-0.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1F7A54]" /> Max {maxMb} MB per file
              </span>
              <span>&middot;</span>
              <span>
                Remaining today: {quotas?.remaining?.uploads ?? '-'} / {uploadsLimit}
              </span>
            </p>
          </div>
        </div>
        <span className="px-4 py-2 rounded-full bg-[#FF5A45] text-white text-xs font-semibold shrink-0">
          Browse Files
        </span>
      </div>

      {/* Active Upload Progress Bars */}
      {uploadingFiles.length > 0 && (
        <div className="space-y-2">
          {uploadingFiles.map((u, idx) => (
            <div
              key={idx}
              className="p-3.5 bg-white border border-[#E6E4DF] rounded-2xl flex items-center justify-between gap-4 text-xs"
            >
              <span className="font-semibold text-[#1B1B1B] truncate">{u.name}</span>
              {u.error ? (
                <span className="text-[#C63623] font-medium">{u.error}</span>
              ) : (
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-[#5C5B56]">{u.stage}</span>
                  <span className="font-mono font-bold text-[#FF5A45] tabular-nums">{u.progress}%</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Search & Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All Types' },
            { id: 'pdf', label: 'PDF' },
            { id: 'docx', label: 'DOCX' },
            { id: 'tabular', label: 'Excel / CSV' },
            { id: 'other', label: 'Text / Images' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                typeFilter === f.id
                  ? 'bg-[#1B1B1B] text-white'
                  : 'bg-white border border-[#E6E4DF] text-[#5C5B56] hover:text-[#1B1B1B]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#7A7870] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter documents..."
            className="w-full pl-9 pr-3.5 py-2 rounded-full bg-white border border-[#E6E4DF] text-xs text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none focus:border-[#1B1B1B]"
          />
        </div>
      </div>

      {/* Documents List */}
      {authStatus === 'loading' || documentsLoading ? (
        <div className="space-y-3" aria-label="Loading library documents">
          <div className="h-16 rounded-[20px] bg-white border border-[#E6E4DF] animate-pulse" />
          <div className="h-16 rounded-[20px] bg-white border border-[#E6E4DF] animate-pulse" />
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="editorial-card p-12 text-center text-xs text-[#5C5B56]">
          {documents.length === 0
            ? 'No documents in this workspace yet. Drop a file above to get started.'
            : 'No documents match your current search or filter.'}
        </div>
      ) : (
        <div className="editorial-card overflow-hidden">
          <div className="divide-y divide-[#ECEAE2]">
            {filteredDocuments.map((doc) => {
              const isTabular = ['xlsx', 'xls', 'csv'].includes((doc.fileType || '').toLowerCase());
              const hasOcr = Boolean((doc.currentVersion as any)?.ocrApplied);
              return (
                <div
                  key={doc.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F5]/70 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isTabular ? 'bg-[#85CDAE]/25 text-[#1F7A54]' : 'bg-[#FFF0ED] text-[#FF5A45]'
                      }`}
                    >
                      {isTabular ? <FileSpreadsheet className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-heading font-bold text-[#1B1B1B] truncate max-w-md">
                          {doc.title}
                        </span>
                        {hasOcr && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#85CDAE]/25 text-[#1F7A54] text-[10px] font-semibold">
                            <ScanText className="w-3 h-3" />
                            <span>OCR Indexed</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#5C5B56] font-mono flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="uppercase font-semibold">{doc.fileType}</span>
                        <span>&middot;</span>
                        <span>{doc.currentVersion?.pageCount || 1} pages</span>
                        {doc.currentVersion?.sha256 && (
                          <>
                            <span>&middot;</span>
                            <span>sha256: {doc.currentVersion.sha256.slice(0, 10)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Direct Cross-Tool Deep Links */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Link
                      href={`/workspace?doc=${doc.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-[11px] font-semibold transition-colors"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Ask Doc</span>
                    </Link>
                    <Link
                      href="/workspace/compare"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F6F5F0] hover:bg-[#ECEAE2] text-[#1B1B1B] text-[11px] font-semibold transition-colors"
                    >
                      <GitCompareArrows className="w-3 h-3" />
                      <span>Compare</span>
                    </Link>
                    <Link
                      href="/workspace/summarize-translate"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F6F5F0] hover:bg-[#ECEAE2] text-[#1B1B1B] text-[11px] font-semibold transition-colors"
                    >
                      <Languages className="w-3 h-3" />
                      <span>Summarize</span>
                    </Link>
                    <Link
                      href={isTabular ? '/workspace/studio?tab=excel' : '/workspace/studio?tab=editor'}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F6F5F0] hover:bg-[#ECEAE2] text-[#1B1B1B] text-[11px] font-semibold transition-colors"
                    >
                      <PenTool className="w-3 h-3" />
                      <span>Studio</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDownload(doc.id)}
                      className="p-2 rounded-full border border-[#E6E4DF] text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#F6F5F0]"
                      title="Download Original"
                      aria-label={`Download ${doc.title}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === doc.id}
                      onClick={() => handleDelete(doc.id)}
                      className="p-2 rounded-full border border-[#E6E4DF] text-[#5C5B56] hover:text-[#C63623] hover:bg-[#FFF0ED] disabled:opacity-50"
                      title="Delete Document"
                      aria-label={`Delete ${doc.title}`}
                    >
                      {deletingId === doc.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
