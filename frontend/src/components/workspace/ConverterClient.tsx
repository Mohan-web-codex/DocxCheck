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

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0EFEB] text-[#1B1B1B]">
              <FileType className="w-5 h-5 text-[#9D92F4]" />
            </span>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#1B1B1B] font-display">
              Deterministic File Converter
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#1B1B1B]/70">
            Bi-directional format conversion with structural layout preservation. No external LibreOffice or Python binaries.
          </p>
        </div>

        {/* Quota Pill */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#85CDAE]/20 border border-[#85CDAE]/40 text-xs font-medium text-[#1B1B1B]">
            <CheckCircle2 className="w-4 h-4 text-[#85CDAE]" />
            <span>100% Pure JavaScript Runtime</span>
          </div>
          {quotas && (
            <div className="text-xs text-[#1B1B1B]/60 font-mono bg-[#F0EFEB] px-3 py-1.5 rounded-full border border-black/5">
              Daily Conversions: {quotas.usage.conversions ?? 0} / {quotas.policy.dailyConversionLimit ?? 5}
            </div>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FF5A45]/10 border border-[#FF5A45]/30 flex items-start justify-between gap-3 text-sm text-[#FF5A45]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-xs underline hover:opacity-80">
            Dismiss
          </button>
        </div>
      )}

      {/* Mandatory Layout Disclaimer for PDF -> DOCX */}
      {hasPdfToDocxInSelection && (
        <div className="p-4 rounded-2xl bg-[#EAB308]/15 border border-[#EAB308]/40 flex items-start gap-3 text-xs text-[#1B1B1B] leading-relaxed">
          <AlertTriangle className="w-5 h-5 shrink-0 text-[#EAB308] mt-0.5" />
          <div>
            <span className="font-bold">Layout Approximation Notice:</span> Complex PDF layouts use approximate structural reconstruction; verify formatting before final use. Original files remain completely unchanged.
          </div>
        </div>
      )}

      {/* Conversion Builder Card */}
      <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-6">
        <h2 className="text-base font-bold text-[#1B1B1B] font-display flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-[#9D92F4]" />
          Configure New Conversion
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Source Document */}
          <div>
            <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-2">
              Source Document
            </label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-sm text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B]"
            >
              <option value="">-- Choose document --</option>
              {convertibleDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} ({(doc.fileType || '').toUpperCase()})
                </option>
              ))}
            </select>
            {convertibleDocs.length === 0 && !documentsLoading && (
              <p className="mt-1 text-xs text-[#1B1B1B]/50">
                No convertible files in workspace. Upload DOCX, PDF, XLSX, CSV, MD, HTML, or TXT in{' '}
                <Link href="/workspace/library" className="underline font-medium text-[#1B1B1B]">
                  Library
                </Link>
                .
              </p>
            )}
          </div>

          {/* Target Format */}
          <div>
            <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-2">
              Target Output Format
            </label>
            <select
              value={targetFormat}
              onChange={(e) => setTargetFormat(e.target.value)}
              disabled={!selectedDoc || availableTargetFormats.length === 0}
              className="w-full px-4 py-2.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-sm text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B] disabled:opacity-50"
            >
              {availableTargetFormats.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt.toUpperCase()}
                </option>
              ))}
            </select>
            {selectedDoc && availableTargetFormats.length > 0 && (
              <p className="mt-1 text-[11px] text-[#1B1B1B]/60 font-mono">
                {selectedSourceFormat.toUpperCase()} → {targetFormat.toUpperCase()}
              </p>
            )}
          </div>

          {/* Page Range */}
          <div>
            <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-2">
              Page Range (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. 1-5, 8 or leave blank for all"
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              disabled={!selectedDoc}
              className="w-full px-4 py-2.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-sm text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B] disabled:opacity-50"
            />
          </div>
        </div>

        {/* Options & Add Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-black/5">
          <div className="flex items-center gap-6 text-xs text-[#1B1B1B]/80">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveTables}
                onChange={(e) => setPreserveTables(e.target.checked)}
                className="rounded border-black/20 text-[#1B1B1B] focus:ring-0"
              />
              <span>Preserve Structural Tables</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveImages}
                onChange={(e) => setPreserveImages(e.target.checked)}
                className="rounded border-black/20 text-[#1B1B1B] focus:ring-0"
              />
              <span>Preserve Embedded Images</span>
            </label>
          </div>

          <button
            onClick={handleAddToQueue}
            disabled={!selectedDoc || !targetFormat}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F0EFEB] hover:bg-black/10 text-xs font-semibold text-[#1B1B1B] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>Add to Batch Queue</span>
          </button>
        </div>
      </div>

      {/* Batch Queue Section */}
      {queue.length > 0 && (
        <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#9D92F4]" />
              <h3 className="text-sm font-bold text-[#1B1B1B]">
                Pending Batch Queue ({queue.length} job{queue.length > 1 ? 's' : ''})
              </h3>
            </div>

            <button
              onClick={handleRunBatch}
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>Start All Conversions</span>
                </>
              )}
            </button>
          </div>

          <div className="divide-y divide-black/5 border border-black/5 rounded-xl overflow-hidden">
            {queue.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex items-center justify-between text-xs bg-[#FAF9F5] hover:bg-[#F0EFEB]/60 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[#1B1B1B]">{item.documentTitle}</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-full bg-white border border-black/5">
                    <span>{item.sourceFormat.toUpperCase()}</span>
                    <span>→</span>
                    <span className="font-bold text-[#9D92F4]">{item.targetFormat.toUpperCase()}</span>
                  </div>
                  {item.pageRange && (
                    <span className="text-[11px] text-[#1B1B1B]/60 font-mono">Pages: {item.pageRange}</span>
                  )}
                </div>

                <button
                  onClick={() => handleRemoveFromQueue(item.id)}
                  className="p-1.5 rounded-lg hover:bg-[#FF5A45]/10 text-[#FF5A45] transition-colors"
                  title="Remove"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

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
            <table className="w-full text-left text-xs">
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
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#9D92F4]/20 text-[#1B1B1B] font-semibold text-[11px]">
                            <Loader2 className="w-3 h-3 animate-spin text-[#9D92F4]" /> {conv.status}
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
