'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  GitCompareArrows,
  Languages,
  Loader2,
  PenTool,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const LibraryClient: React.FC = () => {
  const { documents, documentsLoading, quotas, refreshDocuments, refreshQuotas } = useWorkspace();
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('all');
  const [uploadingFiles, setUploadingFiles] = useState<Array<{ name: string; progress: number; stage: string; error?: string }>>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const maxMb = Math.round((quotas?.policy?.maxBytesPerFile || 50 * 1024 * 1024) / (1024 * 1024));

  const filtered = useMemo(() => {
    return documents.filter((doc) => {
      const q = search.trim().toLowerCase();
      const matchesSearch = !q || doc.title.toLowerCase().includes(q);
      const ext = (doc.fileType || 'txt').toLowerCase();
      const matchesFmt = formatFilter === 'all' || ext === formatFilter;
      return matchesSearch && matchesFmt;
    });
  }, [documents, search, formatFilter]);

  const handleUpload = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setActionError(null);
    setUploadingFiles(files.map((f) => ({ name: f.name, progress: 10, stage: 'uploading' })));

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const res = await api.documents.uploadFile(file, (pct) => {
          setUploadingFiles((prev) =>
            prev.map((it, idx) => (idx === i ? { ...it, progress: pct, stage: pct < 100 ? 'uploading' : 'queued' } : it))
          );
        });
        await api.jobs.pollUntilComplete(res.job.id, 700, 45, (job) => {
          setUploadingFiles((prev) =>
            prev.map((it, idx) => (idx === i ? { ...it, stage: job.stage || job.status } : it))
          );
        });
        setUploadingFiles((prev) => prev.map((it, idx) => (idx === i ? { ...it, progress: 100, stage: 'completed' } : it)));
        await refreshDocuments();
        await refreshQuotas();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        setUploadingFiles((prev) => prev.map((it, idx) => (idx === i ? { ...it, error: msg, stage: 'failed' } : it)));
      }
    }

    setTimeout(() => {
      setUploadingFiles((prev) => prev.filter((u) => Boolean(u.error)));
    }, 3500);
  };

  const handleDelete = async (docId: string) => {
    setDeletingId(docId);
    setActionError(null);
    try {
      await api.documents.delete(docId);
      await refreshDocuments();
      await refreshQuotas();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete document');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-[#141413]">My Documents</h1>
          <p className="text-xs text-[#57534E] mt-1">
            Isolated workspace library with immutable v1 originals, SHA-256 digests, and Auto-OCR indexing.
          </p>
        </div>
        <span className="text-xs font-mono text-[#57534E] bg-white border border-[#E6E2D8] px-3 py-1.5 rounded-full self-start sm:self-auto">
          {documents.length} {documents.length === 1 ? 'document' : 'documents'}
        </span>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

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
        className="editorial-card border-2 border-dashed border-[#D6D0C2] hover:border-[#D9381E] transition-colors p-6 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer"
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
          <div className="w-11 h-11 rounded-2xl bg-[#FDF2F0] text-[#D9381E] flex items-center justify-center shrink-0">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-heading font-bold text-[#141413]">
              Drop PDF, DOCX, XLSX, CSV, TXT, or scanned images to index
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1F6E43]" /> Max {maxMb} MB per file
              </span>
              <span>&middot;</span>
              <span>Open Access &middot; Auto-OCR enabled</span>
            </p>
          </div>
        </div>
        <span className="px-4 py-2 rounded-full bg-[#D9381E] text-white text-xs font-semibold shrink-0">Browse Files</span>
      </div>

      {uploadingFiles.length > 0 && (
        <div className="space-y-2">
          {uploadingFiles.map((u, idx) => (
            <div key={idx} className="p-3.5 bg-white border border-[#E6E2D8] rounded-2xl flex items-center justify-between gap-4 text-xs">
              <span className="font-semibold text-[#141413] truncate">{u.name}</span>
              {u.error ? (
                <span className="text-[#D9381E] font-medium">{u.error}</span>
              ) : (
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-[#57534E]">{u.stage}</span>
                  <span className="font-mono font-bold text-[#D9381E] tabular-nums">{u.progress}%</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#57534E] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents by title..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E6E2D8] text-xs text-[#141413] focus:outline-none focus:border-[#141413]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'pdf', 'docx', 'xlsx', 'csv', 'txt'].map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormatFilter(fmt)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold uppercase border transition-colors ${
                formatFilter === fmt
                  ? 'bg-[#141413] text-white border-[#141413]'
                  : 'bg-white text-[#57534E] border-[#E6E2D8] hover:text-[#141413]'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      <div className="editorial-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-[#F3F0E8]/70 border-b border-[#E6E2D8] text-[10px] uppercase tracking-wider text-[#57534E]">
              <tr>
                <th className="py-3 px-4 font-bold">Document</th>
                <th className="py-3 px-4 font-bold">Format</th>
                <th className="py-3 px-4 font-bold">Pages &amp; Digest</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E0]">
              {documentsLoading && documents.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#57534E]">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#D9381E]" />
                    Loading workspace library...
                  </td>
                </tr>
              )}
              {!documentsLoading && filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#57534E]">
                    No documents found. Drop a file above to begin.
                  </td>
                </tr>
              )}
              {filtered.map((doc) => (
                <tr key={doc.id} className="hover:bg-[#FBF9F5]/80">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 text-[#D9381E] shrink-0" />
                      <span className="font-semibold text-[#141413] truncate max-w-[240px]">{doc.title}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono uppercase text-[#57534E] font-semibold">
                    {doc.fileType || 'txt'}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#57534E] tabular-nums">
                    {doc.currentVersion?.pageCount || 1} pgs &middot; {(doc.currentVersion?.sha256 || doc.id).slice(0, 10)}
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF6F1] text-[#1F6E43] border border-[#C3DFCE] text-[10px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{doc.currentVersion?.status || 'Indexed'}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        href={`/workspace?doc=${doc.id}`}
                        className="px-2.5 py-1 rounded-lg bg-[#141413] text-white text-[11px] font-semibold hover:bg-[#D9381E]"
                      >
                        Ask Doc
                      </Link>
                      <Link
                        href="/workspace/compare"
                        title="Compare"
                        className="p-1.5 rounded-lg bg-[#F3F0E8] text-[#141413] hover:bg-[#E6E2D8]"
                      >
                        <GitCompareArrows className="w-3.5 h-3.5" />
                      </Link>
                      <Link
                        href="/workspace/summarize-translate"
                        title="Summarize & Translate"
                        className="p-1.5 rounded-lg bg-[#F3F0E8] text-[#141413] hover:bg-[#E6E2D8]"
                      >
                        <Languages className="w-3.5 h-3.5" />
                      </Link>
                      <Link
                        href="/workspace/studio"
                        title="Document Studio"
                        className="p-1.5 rounded-lg bg-[#F3F0E8] text-[#141413] hover:bg-[#E6E2D8]"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.id)}
                        disabled={deletingId === doc.id}
                        title="Delete document"
                        className="p-1.5 rounded-lg bg-[#FDF2F0] text-[#D9381E] hover:bg-[#F5C6BE]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
