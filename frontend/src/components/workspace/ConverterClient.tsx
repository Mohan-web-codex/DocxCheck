'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileCode,
  FileSpreadsheet,
  FileText,
  FileType,
  HardDrive,
  Info,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  UploadCloud,
  XCircle,
  Zap,
} from 'lucide-react';
import { api, ApiError, ConversionJob } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const SUPPORTED_CONVERSIONS: Record<string, string[]> = {
  docx: ['pdf', 'html', 'txt'],
  pdf: ['docx', 'txt'],
  xlsx: ['csv'],
  csv: ['xlsx'],
  md: ['html', 'docx', 'pdf'],
  html: ['docx', 'txt'],
  txt: ['pdf', 'docx'],
};

interface QueueItem {
  id: string;
  documentId: string;
  documentTitle: string;
  sourceFormat: string;
  targetFormat: string;
  pageRange?: string;
  preserveTables: boolean;
  preserveImages: boolean;
}

export const ConverterClient: React.FC = () => {
  const {
    quotas,
    documents,
    documentsLoading,
    refreshDocuments,
    refreshQuotas,
  } = useWorkspace();

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [targetFormat, setTargetFormat] = useState<string>('');
  const [pageRange, setPageRange] = useState<string>('');
  const [preserveTables, setPreserveTables] = useState<boolean>(true);
  const [preserveImages, setPreserveImages] = useState<boolean>(true);

  const [activeConversions, setActiveConversions] = useState<ConversionJob[]>([]);
  const [conversionsLoading, setConversionsLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [uploadingFiles, setUploadingFiles] = useState<boolean>(false);
  const [showDocPicker, setShowDocPicker] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Available documents that can be converted
  const convertibleDocs = useMemo(() => {
    return documents.filter((d) => {
      const ext = (d.fileType || d.title || '').toLowerCase().split('.').pop() || '';
      return Object.keys(SUPPORTED_CONVERSIONS).includes(ext);
    });
  }, [documents]);

  const selectedDoc = useMemo(() => {
    return documents.find((d) => d.id === selectedDocId);
  }, [documents, selectedDocId]);

  const selectedSourceFormat = useMemo(() => {
    if (!selectedDoc) return '';
    return (selectedDoc.fileType || selectedDoc.title || '').toLowerCase().split('.').pop() || '';
  }, [selectedDoc]);

  const availableTargetFormats = useMemo(() => {
    if (!selectedSourceFormat) return [];
    return SUPPORTED_CONVERSIONS[selectedSourceFormat] || [];
  }, [selectedSourceFormat]);

  // Update default target format when source document changes
  useEffect(() => {
    if (availableTargetFormats.length > 0) {
      setTargetFormat(availableTargetFormats[0]);
    } else {
      setTargetFormat('');
    }
  }, [availableTargetFormats]);

  const loadConversions = useCallback(async () => {
    setConversionsLoading(true);
    try {
      const res = await api.conversions.list(25, 0);
      setActiveConversions(res.conversions || []);
    } catch (err: any) {
      console.warn('Failed to load conversions:', err);
    } finally {
      setConversionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConversions();
  }, [loadConversions]);

  // Periodic polling for active conversions
  useEffect(() => {
    const hasPending = activeConversions.some(
      (c) => c.status === 'queued' || c.status === 'processing'
    );
    if (!hasPending) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.conversions.list(25, 0);
        setActiveConversions(res.conversions || []);
        const stillPending = (res.conversions || []).some(
          (c) => c.status === 'queued' || c.status === 'processing'
        );
        if (!stillPending) {
          await refreshQuotas();
        }
      } catch (err) {
        console.warn('Polling error:', err);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [activeConversions, refreshQuotas]);

  const handleAddToQueue = () => {
    if (!selectedDoc || !targetFormat) return;

    const newItem: QueueItem = {
      id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      documentId: selectedDoc.id,
      documentTitle: selectedDoc.title,
      sourceFormat: selectedSourceFormat,
      targetFormat,
      pageRange: pageRange.trim() || undefined,
      preserveTables,
      preserveImages,
    };

    setQueue((prev) => [...prev, newItem]);
    setSelectedDocId('');
    setPageRange('');
  };

  const handleRemoveFromQueue = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRunBatch = async () => {
    if (queue.length === 0) return;
    setError(null);
    setSubmitting(true);

    try {
      const batchPayload = queue.map((item) => ({
        sourceDocumentId: item.documentId,
        targetFormat: item.targetFormat,
        options: {
          pageRange: item.pageRange,
          preserveTables: item.preserveTables,
          preserveImages: item.preserveImages,
        },
      }));

      await api.conversions.createBatch(batchPayload);
      setQueue([]);
      await loadConversions();
      await refreshQuotas();
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'QUOTA_EXCEEDED') {
        setError(`Daily conversion quota reached: ${err.message}`);
      } else {
        setError(err.message || 'Failed to submit conversions');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const hasPdfToDocxInSelection =
    (selectedSourceFormat === 'pdf' && targetFormat === 'docx') ||
    queue.some((q) => q.sourceFormat === 'pdf' && q.targetFormat === 'docx');

  const handleAddSpecificDocToQueue = (doc: { id: string; title: string; fileType: string }) => {
    const ext = (doc.fileType || doc.title || '').toLowerCase().split('.').pop() || '';
    const targets = SUPPORTED_CONVERSIONS[ext] || [];
    if (targets.length === 0) return;

    const newItem: QueueItem = {
      id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      documentId: doc.id,
      documentTitle: doc.title,
      sourceFormat: ext,
      targetFormat: targets[0],
      pageRange: '',
      preserveTables,
      preserveImages,
    };
    setQueue((prev) => [...prev, newItem]);
  };

  const handleDirectDropOrPick = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingFiles(true);
    setError(null);
    try {
      for (const file of Array.from(fileList)) {
        const res = await api.documents.uploadFile(file);
        if (res.job?.id) {
          await api.jobs.pollUntilComplete(res.job.id, 700, 40).catch(() => {});
        }
        if (res.document) {
          handleAddSpecificDocToQueue({
            id: res.document.id,
            title: res.document.title || file.name,
            fileType: file.name.split('.').pop() || 'txt',
          });
        }
      }
      await Promise.all([refreshDocuments(), refreshQuotas()]);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    } finally {
      setUploadingFiles(false);
      setDragActive(false);
    }
  };

  const updateQueueItem = (id: string, patch: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Action Strip: Quota Pill & Coral Convert Batch Button matching File Converter.png */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5B56]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#85CDAE]/20 border border-[#85CDAE]/40 text-[#1B1B1B] font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#1F7A54]" />
            <span>Pure-JS Deterministic Engine</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F0EFEB] text-[11px] font-mono text-[#5C5B56]">
            Formula-Injection-Safe CSV
          </span>
        </div>

        <div className="flex flex-col sm:items-end gap-1 ml-auto">
          <div className="flex flex-wrap items-center gap-2.5">
            {quotas && (
              <span className="px-3 py-1.5 rounded-full bg-white border border-[#E2DFD6] text-xs font-mono text-[#171614] tabular-nums">
                <strong className="text-[#C93B26]">
                  {Math.max(0, (quotas.policy.dailyConversionLimit ?? 3) - (quotas.usage.conversions ?? 0))} of{' '}
                  {quotas.policy.dailyConversionLimit ?? 3}
                </strong>{' '}
                conversions left
              </span>
            )}
            <button
              type="button"
              onClick={handleRunBatch}
              disabled={submitting || queue.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#C93B26] hover:bg-[#A92E1C] disabled:opacity-45 text-white text-xs font-semibold transition-colors"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 fill-current" />}
              <span>{submitting ? 'Converting...' : `Convert Batch (${queue.length})`}</span>
            </button>
          </div>
          {queue.length === 0 && (
            <span className="text-[11px] text-[#525049]">
              Add a document below to queue a deterministic conversion.
            </span>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FFF0ED] border border-[#FF5A45]/30 flex items-start justify-between gap-3 text-xs text-[#C63623]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Large Top Dropzone Card matching DocxCheck — Document Studio (File Converter).png */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          handleDirectDropOrPick(e.dataTransfer.files);
        }}
        className={`rounded-[24px] bg-white border p-6 sm:p-10 text-center space-y-4 shadow-2xs transition-colors ${
          dragActive ? 'border-[#FF5A45] ring-2 ring-[#FF5A45]/20' : 'border-[#E6E4DF]'
        }`}
      >
        <div className="w-11 h-11 rounded-full bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center mx-auto">
          {uploadingFiles ? <Loader2 className="w-5 h-5 animate-spin" /> : <UploadCloud className="w-5 h-5" />}
        </div>

        <div className="space-y-1 max-w-lg mx-auto">
          <h2 className="text-lg sm:text-xl font-heading font-bold text-[#1B1B1B]">
            Drop DOCX, PDF, XLSX, CSV, MD, HTML, or TXT files here
          </h2>
          <p className="text-xs text-[#5C5B56]">
            Supports batch conversion up to 10 MB per guest file &middot; Strict workspace isolation &amp; Auto-OCR enabled
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setShowDocPicker((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F6F5F0] hover:bg-[#ECEAE2] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] transition-colors"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Add from My Documents</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold cursor-pointer transition-colors">
            <Plus className="w-3.5 h-3.5" />
            <span>{uploadingFiles ? 'Uploading...' : 'Browse Local Files'}</span>
            <input
              type="file"
              multiple
              accept=".docx,.pdf,.xlsx,.csv,.md,.html,.txt"
              className="hidden"
              onChange={(e) => handleDirectDropOrPick(e.target.files)}
            />
          </label>
        </div>

        {showDocPicker && (
          <div className="max-w-xl mx-auto p-3 rounded-2xl bg-[#FAF9F5] border border-[#E6E4DF] text-left space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#1B1B1B]">
              <span>Select Workspace Document ({convertibleDocs.length} convertible)</span>
              {convertibleDocs.length === 0 && (
                <Link href="/workspace/library" className="text-[#C63623] underline">
                  Go to Library
                </Link>
              )}
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1">
              {convertibleDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => handleAddSpecificDocToQueue(doc)}
                  className="w-full px-3 py-2 rounded-xl bg-white hover:bg-[#F0EFEB] border border-[#E6E4DF] text-xs flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="font-medium text-[#1B1B1B] truncate">{doc.title}</span>
                  <span className="font-mono text-[10px] text-[#C63623] font-bold shrink-0">
                    + Queue ({(doc.fileType || '').toUpperCase()})
                  </span>
                </button>
              ))}
              {convertibleDocs.length === 0 && !documentsLoading && (
                <div className="text-[11px] text-[#7A7870] py-2 text-center">
                  No convertible files uploaded yet. Use Browse Local Files above.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Conversion Queue Table Card matching DocxCheck — Document Studio (File Converter).png */}
      <div className="rounded-[24px] bg-white border border-[#E6E4DF] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">Conversion Queue</h3>
            <span className="px-2 py-0.5 rounded-full bg-[#F0EFEB] text-[11px] font-mono text-[#5C5B56] tabular-nums">
              {queue.length} {queue.length === 1 ? 'File' : 'Files'}
            </span>
          </div>

          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => setQueue([])}
              className="text-xs font-semibold text-[#5C5B56] hover:text-[#C63623] transition-colors"
            >
              Clear All
            </button>
          )}
        </div>

        {queue.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-center text-xs text-[#7A7870]">
            Add files from My Documents or drop local files above to stage a batch conversion.
          </div>
        ) : (
          <div className="overflow-x-auto border border-[#ECEAE2] rounded-2xl">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="bg-[#FAF9F5] border-b border-[#E6E4DF] text-[10px] uppercase tracking-wider text-[#5C5B56]">
                  <th className="py-2.5 px-4 font-bold">Source Document</th>
                  <th className="py-2.5 px-4 font-bold">Target Format</th>
                  <th className="py-2.5 px-4 font-bold">Scope / Pages</th>
                  <th className="py-2.5 px-4 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE2]">
                {queue.map((item) => {
                  const fmtOpts = SUPPORTED_CONVERSIONS[item.sourceFormat] || [item.targetFormat];
                  return (
                    <tr key={item.id} className="hover:bg-[#FAF9F5]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="px-2 py-0.5 rounded bg-[#F0EFEB] font-mono font-bold text-[10px] uppercase text-[#1B1B1B]">
                            {item.sourceFormat}
                          </span>
                          <span className="font-semibold text-[#1B1B1B] truncate max-w-[220px]">
                            {item.documentTitle}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Target format for ${item.documentTitle}`}
                          value={item.targetFormat}
                          onChange={(e) => updateQueueItem(item.id, { targetFormat: e.target.value })}
                          className="px-3 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] font-mono text-xs font-semibold text-[#1B1B1B]"
                        >
                          {fmtOpts.map((fmt) => (
                            <option key={fmt} value={fmt}>
                              {fmt.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={item.pageRange || ''}
                          onChange={(e) => updateQueueItem(item.id, { pageRange: e.target.value })}
                          placeholder="All pages"
                          className="w-28 px-2.5 py-1 rounded-lg bg-[#FAF9F5] border border-[#E6E4DF] text-xs font-mono text-[#1B1B1B]"
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveFromQueue(item.id)}
                          aria-label={`Remove ${item.documentTitle}`}
                          className="p-1.5 rounded-lg hover:bg-[#FFF0ED] text-[#C63623] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Amber PDF -> DOCX Layout Disclosure */}
        {hasPdfToDocxInSelection && (
          <div className="p-3.5 rounded-2xl bg-[#FFF7ED] border border-[#FDBA74] flex items-start gap-2.5 text-xs text-[#9A3412] leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
            <span>
              <strong>Layout Approximation Notice:</strong> Complex PDF layouts use approximate structural reconstruction; preview formatted sections before final sign-off.
            </span>
          </div>
        )}

        {/* Bottom Toggles & Truthful Immutability Note */}
        <div className="pt-2 border-t border-[#ECEAE2] flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#1B1B1B]">
              <input
                type="checkbox"
                checked={preserveTables}
                onChange={(e) => {
                  const val = e.target.checked;
                  setPreserveTables(val);
                  setQueue((prev) => prev.map((q) => ({ ...q, preserveTables: val })));
                }}
                className="rounded border-[#D6D3CB] text-[#1B1B1B]"
              />
              <span>Preserve Tables</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#1B1B1B]">
              <input
                type="checkbox"
                checked={preserveImages}
                onChange={(e) => {
                  const val = e.target.checked;
                  setPreserveImages(val);
                  setQueue((prev) => prev.map((q) => ({ ...q, preserveImages: val })));
                }}
                className="rounded border-[#D6D3CB] text-[#1B1B1B]"
              />
              <span>Preserve Images</span>
            </label>
          </div>

          <span className="px-3.5 py-1.5 rounded-full bg-[#FAF9F5] border border-[#ECEAE2] text-[11px] text-[#5C5B56]">
            Original files stay immutable &middot; Strict workspace isolation &middot; Private encrypted storage
          </span>
        </div>
      </div>

      {/* Recent Conversions History */}
      <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#1B1B1B] font-display">
              Conversion Activity & Downloads
            </h3>
            <p className="text-xs text-[#1B1B1B]/60 mt-0.5">
              Workspace conversions executed with deterministic format transformers.
            </p>
          </div>

          <button
            onClick={loadConversions}
            disabled={conversionsLoading}
            className="p-2 rounded-xl bg-[#F0EFEB] hover:bg-black/10 text-[#1B1B1B] transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${conversionsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {activeConversions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-black/10 text-[#1B1B1B]/60 uppercase tracking-wider font-semibold">
                  <th className="pb-3 pr-4">Document</th>
                  <th className="pb-3 pr-4">Transformation</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Output Size</th>
                  <th className="pb-3 pr-4">Created</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {activeConversions.map((conv) => {
                  const isDone = conv.status === 'completed';
                  const isPending = conv.status === 'queued' || conv.status === 'processing';
                  const isFailed = conv.status === 'failed';

                  return (
                    <tr key={conv.id} className="hover:bg-[#FAF9F5]">
                      <td className="py-3 pr-4 font-medium text-[#1B1B1B]">
                        {conv.source_document_title || 'Document'}
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-[#F0EFEB] text-[#1B1B1B]">
                          {conv.source_format.toUpperCase()} → {conv.target_format.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        {isDone ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#85CDAE]/20 text-[#1B1B1B] font-semibold text-[11px]">
                            <Check className="w-3 h-3 text-[#85CDAE]" /> Completed
                          </span>
                        ) : isPending ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#171614] font-semibold text-[11px]">
                            <Loader2 className="w-3 h-3 animate-spin text-[#1D4ED8]" /> {conv.status}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF5A45]/20 text-[#FF5A45] font-semibold text-[11px]">
                            <XCircle className="w-3 h-3" /> Failed
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[#1B1B1B]/70 font-mono">
                        {conv.output_size_bytes
                          ? `${(conv.output_size_bytes / 1024).toFixed(1)} KB`
                          : '—'}
                      </td>
                      <td className="py-3 pr-4 text-[#1B1B1B]/60 text-[11px]">
                        {new Date(conv.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 text-right">
                        {isDone ? (
                          <a
                            href={api.conversions.getDownloadUrl(conv.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold shadow-2xs transition-all"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </a>
                        ) : (
                          <span className="text-[#1B1B1B]/30">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-[#1B1B1B]/50">
            No file conversions executed yet in this workspace.
          </div>
        )}
      </div>
    </div>
  );
};
