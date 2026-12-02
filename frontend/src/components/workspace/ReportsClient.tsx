'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileCheck,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { api, ApiError, EvidenceReport } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const REPORT_TYPES = [
  { id: 'full_dossier', label: 'Full Evidence Dossier', desc: 'Comprehensive audit spanning all comparisons, extracts, and math' },
  { id: 'comparison_audit', label: 'Comparison Audit', desc: 'Focuses strictly on semantic and structural document redlines' },
  { id: 'financial_spreadsheet', label: 'Financial / Tabular Audit', desc: 'Statistical distributions, anomalies, and correlation sheets' },
  { id: 'executive_brief', label: 'Executive Brief', desc: 'High-level synthesis with key findings and methodology overview' },
];

export const ReportsClient: React.FC = () => {
  const {
    quotas,
    documents,
    documentsLoading,
    refreshDocuments,
    refreshQuotas,
  } = useWorkspace();

  const [reports, setReports] = useState<EvidenceReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState<boolean>(true);
  const [selectedReport, setSelectedReport] = useState<EvidenceReport | null>(null);
  const [activeTypeFilter, setActiveTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // New Report Modal / Form
  const [showBuilderModal, setShowBuilderModal] = useState<boolean>(false);
  const [reportTitle, setReportTitle] = useState<string>('');
  const [reportType, setReportType] = useState<string>('full_dossier');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [creatingReport, setCreatingReport] = useState<boolean>(false);

  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const typeParam = activeTypeFilter === 'all' ? undefined : activeTypeFilter;
      const res = await api.reports.list(typeParam, 30, 0);
      setReports(res.reports || []);
      if (res.reports?.length > 0 && !selectedReport) {
        setSelectedReport(res.reports[0]);
      }
    } catch (err: any) {
      console.warn('Failed to load reports:', err);
    } finally {
      setReportsLoading(false);
    }
  }, [activeTypeFilter, selectedReport]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleToggleDocSelect = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const handleSelectAllDocs = () => {
    if (selectedDocIds.length === documents.length) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(documents.map((d) => d.id));
    }
  };

  const handleCreateReport = async () => {
    if (!reportTitle.trim()) {
      setError('Please provide a report title');
      return;
    }

    setError(null);
    setCreatingReport(true);

    try {
      const res = await api.reports.create({
        title: reportTitle.trim(),
        reportType,
        sourceDocumentIds: selectedDocIds,
        reviewNotes: reviewNotes.trim() || undefined,
      });

      setShowBuilderModal(false);
      setReportTitle('');
      setReviewNotes('');
      setSelectedDocIds([]);
      await loadReports();
      await refreshQuotas();
      setSelectedReport(res.report);
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'QUOTA_EXCEEDED') {
        setError(`Daily evidence report limit reached: ${err.message}`);
      } else {
        setError(err.message || 'Failed to compile evidence report');
      }
    } finally {
      setCreatingReport(false);
    }
  };

  const handleExport = async (format: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | 'json' | 'html') => {
    if (!selectedReport?.id) return;
    setExportingFormat(format);
    setError(null);

    try {
      const blobOrText = await api.reports.exportReport(selectedReport.id, format);
      const mimeMap: Record<string, string> = {
        pdf: 'application/pdf',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        csv: 'text/csv;charset=utf-8',
        txt: 'text/plain;charset=utf-8',
        json: 'application/json;charset=utf-8',
        html: 'text/html;charset=utf-8',
      };

      const blob =
        typeof blobOrText === 'string'
          ? new Blob([blobOrText], { type: mimeMap[format] || 'text/plain' })
          : blobOrText;

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evidence_report_${selectedReport.id.slice(0, 8)}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      setError(err.message || `Export failed for format ${format.toUpperCase()}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        String(r.report_type || '').toLowerCase().includes(q)
    );
  }, [reports, searchQuery]);

  const p = selectedReport?.report_payload;

  return (
    <div className="p-6 max-w-7xl w-full mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0EFEB] text-[#1B1B1B]">
              <FileCheck className="w-5 h-5 text-[#85CDAE]" />
            </span>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#1B1B1B] font-display">
              Evidence Reports & Insights
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#1B1B1B]/70">
            Multi-layer dossier compilation from comparisons, translations, and deterministic tabular analysis.
          </p>
        </div>

        {/* Quota & Action */}
        <div className="flex items-center gap-3">
          {quotas && (
            <div className="text-xs text-[#1B1B1B]/60 font-mono bg-[#F0EFEB] px-3 py-1.5 rounded-full border border-black/5">
              Daily Limit: {quotas.usage.reports ?? 0} / {quotas.policy.dailyReportLimit ?? 3}
            </div>
          )}

          <button
            onClick={() => setShowBuilderModal(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Generate New Report</span>
          </button>
        </div>
      </div>

      {/* Error Banner */}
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

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Reports List & Filtering */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-4 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1B1B1B]/60 uppercase tracking-wider">
                Saved Reports ({reports.length})
              </span>
              <button
                onClick={loadReports}
                disabled={reportsLoading}
                className="p-1 rounded-lg hover:bg-[#F0EFEB] text-[#1B1B1B]/60 transition-colors"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Filter Pills + Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7A7870] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search archived reports..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none focus:border-[#1B1B1B]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
              {['all', 'full_dossier', 'comparison_audit', 'financial_spreadsheet'].map((tf) => (
                <button
                  key={tf}
                  onClick={() => setActiveTypeFilter(tf)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors whitespace-nowrap ${
                    activeTypeFilter === tf
                      ? 'bg-[#1B1B1B] text-white'
                      : 'bg-[#F0EFEB] text-[#1B1B1B]/70 hover:bg-black/5'
                  }`}
                >
                  {tf === 'all'
                    ? 'All'
                    : tf === 'full_dossier'
                    ? 'Dossier'
                    : tf === 'comparison_audit'
                    ? 'Audit'
                    : 'Financial'}
                </button>
              ))}
            </div>

            {/* List */}
            <div className="divide-y divide-black/5 max-h-[600px] overflow-y-auto pt-2">
              {filteredReports.map((rep) => {
                const isSelected = selectedReport?.id === rep.id;
                return (
                  <div
                    key={rep.id}
                    onClick={() => setSelectedReport(rep)}
                    className={`p-3 rounded-xl cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#FAF9F5] border border-black/10 shadow-2xs'
                        : 'hover:bg-[#F0EFEB]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-[#1B1B1B] line-clamp-1">{rep.title}</h4>
                      <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-black/5 text-[#1B1B1B]/60 shrink-0">
                        {rep.report_type.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5 text-[11px] text-[#1B1B1B]/50 font-mono">
                      <span>{new Date(rep.created_at).toLocaleDateString()}</span>
                      <span>·</span>
                      <span>{rep.report_payload?.findings?.length ?? 0} findings</span>
                    </div>
                  </div>
                );
              })}

              {filteredReports.length === 0 && !reportsLoading && (
                <div className="p-6 text-center text-xs text-[#1B1B1B]/50">
                  No evidence reports found matching your filter.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Paper-Style Live Preview & Export Toolbar */}
        <div className="lg:col-span-8 space-y-4">
          {selectedReport && p ? (
            <div className="space-y-4">
              {/* Export Toolbar */}
              <div className="p-4 rounded-2xl bg-[#F0EFEB] border border-black/5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#1B1B1B]/70 uppercase tracking-wider">
                    Export Dossier:
                  </span>
                  <span className="text-[11px] text-[#1B1B1B]/50 font-mono">
                    7 Deterministic Formats
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['pdf', 'docx', 'xlsx', 'csv', 'txt', 'json', 'html'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      onClick={() => handleExport(fmt)}
                      disabled={!!exportingFormat}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF9F5] border border-black/10 text-xs font-semibold text-[#1B1B1B] uppercase shadow-2xs transition-colors flex items-center gap-1 disabled:opacity-50"
                    >
                      {exportingFormat === fmt ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FileDown className="w-3 h-3 text-[#1B1B1B]/60" />
                      )}
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Paper-Style Preview Card */}
              <div className="p-8 md:p-12 rounded-[22px] bg-white border border-black/10 shadow-sm space-y-8 font-sans">
                {/* Header Section */}
                <div className="border-b border-black/10 pb-6 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono text-[#1B1B1B]/50">
                    <span>REPORT REF: {selectedReport.id.toUpperCase()}</span>
                    <span>{new Date(p.generatedAt).toLocaleString()}</span>
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#1B1B1B] tracking-tight font-display">
                    {p.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1B1B1B] text-white text-[11px] font-medium uppercase font-mono">
                      {p.reportType}
                    </span>
                    <span className="text-xs text-[#1B1B1B]/60">
                      Scope: {p.analysisScope.documentCount} document{p.analysisScope.documentCount !== 1 ? 's' : ''} analyzed
                    </span>
                  </div>
                </div>

                {/* Executive Summary */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-[#1B1B1B] uppercase tracking-wider font-mono flex items-center gap-2">
                    <span className="w-1 h-4 rounded-full bg-[#FF5A45] inline-block" />
                    <span>1.0 Executive Summary</span>
                  </h3>
                  <div className="p-4 rounded-xl bg-[#FAF9F5] border border-black/5 text-sm text-[#1B1B1B]/80 leading-relaxed whitespace-pre-line">
                    {p.executiveSummary}
                  </div>
                </div>

                {/* Methodology */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-[#1B1B1B] uppercase tracking-wider font-mono">
                    2.0 Analytical Methodology & Grounding
                  </h3>
                  <p className="text-xs text-[#1B1B1B]/70 leading-relaxed">{p.methodology}</p>
                </div>

                {/* Analyzed Documents List */}
                {p.documentsAnalyzed && p.documentsAnalyzed.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-[#1B1B1B] uppercase tracking-wider font-mono">
                      3.0 Analyzed Document Corpus
                    </h3>
                    <div className="border border-black/5 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="bg-[#F0EFEB] text-[#1B1B1B]/60">
                          <tr>
                            <th className="py-2 px-3">Title</th>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3">Document ID</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/5">
                          {p.documentsAnalyzed.map((doc, idx) => (
                            <tr key={idx} className="hover:bg-[#FAF9F5]">
                              <td className="py-2 px-3 font-sans font-medium text-[#1B1B1B]">{doc.title}</td>
                              <td className="py-2 px-3 uppercase text-[11px]">{doc.fileType}</td>
                              <td className="py-2 px-3 text-[#1B1B1B]/50">{doc.id.slice(0, 8)}...</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Key Findings */}
                {p.findings && p.findings.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-[#1B1B1B] uppercase tracking-wider font-mono flex items-center gap-2">
                      <span className="w-1 h-4 rounded-full bg-[#FF5A45] inline-block" />
                      <span>4.0 Key Findings &amp; Evidence Citations ({p.findings.length})</span>
                    </h3>
                    <div className="space-y-3">
                      {p.findings.map((f, idx) => (
                        <div
                          key={f.id || idx}
                          className="p-4 rounded-xl border border-black/10 bg-[#FAF9F5] space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#1B1B1B] capitalize">
                              Finding 4.{idx + 1}: {f.category}
                            </span>
                            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-black/5">
                              Confidence: {f.confidence ? `${(f.confidence * 100).toFixed(0)}%` : '100% (Math)'}
                            </span>
                          </div>

                          {f.supportingPassages && f.supportingPassages.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {f.supportingPassages.map((pass, pIdx) => (
                                <div key={pIdx} className="text-xs text-[#1B1B1B]/80 pl-3 border-l-2 border-[#FF5A45]">
                                  <span className="font-semibold">{pass.label}:</span>{' '}
                                  <span className="italic">{pass.text}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Review Notes & Limitations */}
                <div className="space-y-3 pt-4 border-t border-black/10">
                  <h3 className="text-xs font-bold text-[#1B1B1B] uppercase tracking-wider font-mono">
                    5.0 Limitations & Reviewer Notes
                  </h3>
                  {p.reviewNotes && (
                    <div className="p-3.5 rounded-xl bg-[#F0EFEB] text-xs text-[#1B1B1B]/80 font-sans">
                      <span className="font-semibold block mb-0.5">Reviewer Notes:</span>
                      {p.reviewNotes}
                    </div>
                  )}
                  {p.limitations && p.limitations.length > 0 && (
                    <ul className="list-disc list-inside text-xs text-[#1B1B1B]/60 space-y-1">
                      {p.limitations.map((lim, lIdx) => (
                        <li key={lIdx}>{lim}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center rounded-[22px] bg-white border border-black/5 space-y-3">
              <FileCheck className="w-8 h-8 text-[#1B1B1B]/30 mx-auto" />
              <p className="text-sm text-[#1B1B1B]/60">Select an evidence report or generate a new one.</p>
            </div>
          )}
        </div>
      </div>

      {/* Builder Modal */}
      {showBuilderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white rounded-[24px] border border-black/10 shadow-2xl p-6 md:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-black/10 pb-4">
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-[#85CDAE]" />
                <h3 className="text-lg font-bold text-[#1B1B1B] font-display">Compile Evidence Report</h3>
              </div>
              <button
                onClick={() => setShowBuilderModal(false)}
                className="p-1 rounded-lg hover:bg-[#F0EFEB] text-[#1B1B1B]/60"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-1.5">
                  Report Title
                </label>
                <input
                  type="text"
                  placeholder="e.g. Master Verification & Comparative Dossier Q4"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-sm text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-1.5">
                  Report Dossier Type
                </label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-sm text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B]"
                >
                  {REPORT_TYPES.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider">
                    Source Documents ({selectedDocIds.length} selected)
                  </label>
                  <button
                    type="button"
                    onClick={handleSelectAllDocs}
                    className="text-[11px] underline text-[#1B1B1B]/70"
                  >
                    {selectedDocIds.length === documents.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                <div className="border border-black/10 rounded-xl p-3 max-h-40 overflow-y-auto space-y-2 bg-[#FAF9F5]">
                  {documents.map((doc) => (
                    <label key={doc.id} className="flex items-center gap-2.5 text-xs text-[#1B1B1B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedDocIds.includes(doc.id)}
                        onChange={() => handleToggleDocSelect(doc.id)}
                        className="rounded border-black/20 text-[#1B1B1B] focus:ring-0"
                      />
                      <span className="truncate">{doc.title}</span>
                    </label>
                  ))}
                  {documents.length === 0 && (
                    <p className="text-xs text-[#1B1B1B]/50">No documents in workspace.</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-1.5">
                  Auditor / Reviewer Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Additional context, scope limitations, or specific findings to highlight..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full px-4 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-xs text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-black/10">
              <button
                type="button"
                onClick={() => setShowBuilderModal(false)}
                className="px-4 py-2 rounded-xl bg-[#F0EFEB] hover:bg-black/10 text-xs font-semibold text-[#1B1B1B]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateReport}
                disabled={creatingReport || !reportTitle.trim()}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
              >
                {creatingReport ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Compiling Dossier...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#85CDAE]" />
                    <span>Compile Report</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
