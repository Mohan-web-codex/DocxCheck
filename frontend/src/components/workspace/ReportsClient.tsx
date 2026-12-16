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

  const categoryCounts = useMemo(
    () => ({
      all: reports.length,
      comparison_audit: reports.filter((r) => r.report_type === 'comparison_audit').length,
      executive_brief: reports.filter((r) => r.report_type === 'executive_brief').length,
      financial_spreadsheet: reports.filter((r) => r.report_type === 'financial_spreadsheet').length,
      full_dossier: reports.filter((r) => r.report_type === 'full_dossier').length,
    }),
    [reports]
  );

  return (
    <div className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5 pb-12">
      {/* Top Category Filter Bar + Search + Coral Compile New Report CTA matching Reports & Insights.png */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
            {[
              { id: 'all', label: 'All Reports', count: categoryCounts.all, dot: '' },
              { id: 'comparison_audit', label: 'Comparison', count: categoryCounts.comparison_audit, dot: 'bg-[#FF5A45]' },
              { id: 'executive_brief', label: 'Executive Brief', count: categoryCounts.executive_brief, dot: 'bg-[#F4A938]' },
              { id: 'financial_spreadsheet', label: 'Excel Analysis', count: categoryCounts.financial_spreadsheet, dot: 'bg-[#85CDAE]' },
              { id: 'full_dossier', label: 'Full Dossier', count: categoryCounts.full_dossier, dot: 'bg-[#3B5978]' },
            ].map((tab) => {
              const active = activeTypeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTypeFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                    active
                      ? 'bg-[#1B1B1B] text-white border-[#1B1B1B]'
                      : 'bg-white text-[#5C5B56] border-[#E6E4DF] hover:text-[#1B1B1B]'
                  }`}
                >
                  {tab.dot && <span className={`w-2 h-2 rounded-full ${tab.dot}`} />}
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-[#F0EFEB] text-[#5C5B56]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {quotas && (
            <span className="text-[11px] font-mono text-[#57534E] bg-white px-3 py-1.5 rounded-full border border-[#E6E2D8] tabular-nums">
              Reports: {quotas.usage.reports ?? 0} today
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#7A7870] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search archived reports, titles, or dossier types..."
              className="w-full pl-9 pr-4 py-2 rounded-full bg-white border border-[#E6E4DF] text-xs text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none focus:border-[#1B1B1B]"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowBuilderModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FF5A45] hover:bg-[#E54D35] text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Compile New Report</span>
          </button>

          {selectedReport && (
            <button
              type="button"
              onClick={() => handleExport('json')}
              disabled={!!exportingFormat}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-[#F0EFEB] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON Index</span>
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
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

      {/* Main Two-Column Layout matching DocxCheck — Reports & Insights.png */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Saved Reports Cards with Red/Coral Active Accent */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-sm font-heading font-bold text-[#1B1B1B]">
              Saved Reports <span className="font-mono text-xs text-[#7A7870] font-normal">({filteredReports.length})</span>
            </span>
            <button
              type="button"
              onClick={loadReports}
              disabled={reportsLoading}
              className="p-1.5 rounded-lg hover:bg-white text-[#5C5B56] transition-colors"
              title="Refresh reports"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="space-y-2.5 max-h-[650px] overflow-y-auto pr-0.5">
            {filteredReports.map((rep) => {
              const isSelected = selectedReport?.id === rep.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setSelectedReport(rep)}
                  className={`w-full text-left p-4 rounded-2xl bg-white border transition-colors space-y-2 ${
                    isSelected
                      ? 'border-[#C93B26] ring-1 ring-[#C93B26]/20 bg-[#FAF9F5]'
                      : 'border-[#E2DFD6] hover:border-[#171614]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="px-2 py-0.5 rounded-md bg-[#FFF0ED] text-[#C63623] font-semibold uppercase tracking-wide">
                      {rep.report_type.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono text-[#7A7870]">#{rep.id.slice(0, 6).toUpperCase()}</span>
                  </div>
                  <h4 className="text-xs font-heading font-bold text-[#1B1B1B] line-clamp-2 leading-snug">
                    {rep.title}
                  </h4>
                  <div className="flex items-center justify-between text-[11px] text-[#7A7870] font-mono">
                    <span>{new Date(rep.created_at).toLocaleDateString()}</span>
                    <span>{rep.report_payload?.findings?.length ?? 0} findings</span>
                  </div>
                </button>
              );
            })}

            {filteredReports.length === 0 && !reportsLoading && (
              <div className="p-6 rounded-2xl bg-white border border-[#E6E4DF] text-center text-xs text-[#7A7870]">
                No evidence reports found matching your filter.
              </div>
            )}
          </div>

          <div className="p-3 rounded-2xl bg-[#F0EFEB] border border-[#E6E4DF] flex items-center gap-2 text-[11px] text-[#5C5B56]">
            <Shield className="w-3.5 h-3.5 text-[#1F7A54] shrink-0" />
            <span>Strict workspace isolation &middot; Private encrypted archive</span>
          </div>
        </div>

        {/* Right Column: Paper-Style Dossier Preview & 7-Format Export Bar */}
        <div className="lg:col-span-8 min-w-0">
          {selectedReport && p ? (
            <div className="p-6 sm:p-9 rounded-2xl bg-white border border-[#E2DFD6] space-y-7">
              {/* Top Dossier Header & 7 Export Buttons */}
              <div className="space-y-4 pb-5 border-b border-[#ECE9E0]">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-[#FCEEED] text-[#C93B26] flex items-center justify-center shrink-0">
                    <FileCheck className="w-4 h-4" />
                  </span>
                  <h2 className="text-xl sm:text-2xl font-display font-semibold text-[#171614] tracking-tight">
                    {p.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['pdf', 'docx', 'xlsx', 'csv', 'json', 'html', 'txt'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleExport(fmt)}
                      disabled={!!exportingFormat}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase transition-colors inline-flex items-center gap-1 disabled:opacity-50 ${
                        fmt === 'pdf'
                          ? 'bg-[#1B1B1B] hover:bg-black text-white'
                          : 'bg-[#FAF9F5] hover:bg-[#F0EFEB] border border-[#E6E4DF] text-[#1B1B1B]'
                      }`}
                    >
                      {exportingFormat === fmt ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FileDown className="w-3 h-3" />
                      )}
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3-Col Metadata Strip matching Reports & Insights.png */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7870] mb-1">
                    Documents Analyzed
                  </div>
                  <div className="font-heading font-bold text-[#1B1B1B]">
                    {p.analysisScope.documentCount} Workspace File{p.analysisScope.documentCount !== 1 ? 's' : ''}
                  </div>
                  <div className="text-[11px] text-[#5C5B56] mt-0.5 truncate">
                    {p.documentsAnalyzed?.map((d) => d.title).join(', ') || 'Corpus Scope'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7870] mb-1">
                    Inspection Scope
                  </div>
                  <div className="font-heading font-bold text-[#1B1B1B] capitalize">
                    {p.reportType.replace(/_/g, ' ')}
                  </div>
                  <div className="text-[11px] text-[#5C5B56] mt-0.5">
                    {p.findings?.length ?? 0} verified findings logged
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7870] mb-1">
                    Methodology
                  </div>
                  <div className="font-heading font-bold text-[#1B1B1B]">Deterministic + Provenance</div>
                  <div className="text-[11px] text-[#5C5B56] mt-0.5">
                    {new Date(p.generatedAt).toLocaleDateString()}
                  </div>
                </div>
              </div>

              {/* 1. Executive Summary + 4 KPI Cards */}
              <div className="space-y-4">
                <h3 className="text-base font-heading font-bold text-[#1B1B1B] flex items-center gap-2">
                  <span className="w-1 h-4 rounded-full bg-[#C63623]" />
                  <span>1. Executive Summary</span>
                </h3>
                <div className="text-sm text-[#1B1B1B]/85 leading-relaxed whitespace-pre-line">
                  {p.executiveSummary}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2]">
                    <div className="text-[10px] font-bold uppercase text-[#7A7870]">Files Covered</div>
                    <div className="text-xl font-heading font-bold text-[#1B1B1B] mt-0.5 tabular-nums">
                      {p.analysisScope.documentCount}
                    </div>
                    <div className="text-[10px] text-[#5C5B56]">Isolated corpus</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2]">
                    <div className="text-[10px] font-bold uppercase text-[#7A7870]">Findings Logged</div>
                    <div className="text-xl font-heading font-bold text-[#1B1B1B] mt-0.5 tabular-nums">
                      {p.findings?.length ?? 0}
                    </div>
                    <div className="text-[10px] text-[#5C5B56]">Cited blocks</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2]">
                    <div className="text-[10px] font-bold uppercase text-[#7A7870]">Dossier Mode</div>
                    <div className="text-sm font-heading font-bold text-[#C63623] mt-1 capitalize truncate">
                      {p.reportType.replace(/_/g, ' ')}
                    </div>
                    <div className="text-[10px] text-[#5C5B56]">Structured export</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2]">
                    <div className="text-[10px] font-bold uppercase text-[#7A7870]">Audit Formats</div>
                    <div className="text-xl font-heading font-bold text-[#1F7A54] mt-0.5 tabular-nums">7</div>
                    <div className="text-[10px] text-[#5C5B56]">PDF, DOCX, XLSX...</div>
                  </div>
                </div>
              </div>

              {/* 2. Key Findings & Cited Evidence */}
              {p.findings && p.findings.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-base font-heading font-bold text-[#1B1B1B] flex items-center gap-2">
                    <span className="w-1 h-4 rounded-full bg-[#C63623]" />
                    <span>2. Key Findings &amp; Cited Evidence ({p.findings.length})</span>
                  </h3>
                  <div className="space-y-3">
                    {p.findings.map((f, idx) => (
                      <div
                        key={f.id || idx}
                        className="p-5 rounded-2xl border border-[#E6E4DF] bg-white space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="w-6 h-6 rounded-full bg-[#C63623] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <h4 className="text-sm font-heading font-bold text-[#1B1B1B] capitalize">
                              {f.category.replace(/_/g, ' ')}
                            </h4>
                          </div>
                          <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-[#FAF9F5] border border-[#E6E4DF] text-[#5C5B56] shrink-0">
                            {f.confidence ? `${(f.confidence * 100).toFixed(0)}% Conf` : 'Deterministic'}
                          </span>
                        </div>

                        {f.supportingPassages && f.supportingPassages.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {f.supportingPassages.map((pass, pIdx) => (
                              <div
                                key={pIdx}
                                className={`p-3 rounded-xl border text-xs leading-relaxed ${
                                  pIdx % 2 === 1
                                    ? 'bg-[#FFE9E5]/65 border-[#FAC6BE]'
                                    : 'bg-[#FAF9F5] border-[#ECEAE2]'
                                }`}
                              >
                                <div className="text-[10px] font-mono font-bold uppercase text-[#5C5B56] mb-1">
                                  {pass.label}
                                </div>
                                <div className="text-[#1B1B1B]">{pass.text}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Analyzed Corpus Matrix Table */}
              {p.documentsAnalyzed && p.documentsAnalyzed.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-base font-heading font-bold text-[#1B1B1B] flex items-center gap-2">
                    <span className="w-1 h-4 rounded-full bg-[#C63623]" />
                    <span>3. Analyzed Document Corpus</span>
                  </h3>
                  <div className="overflow-x-auto border border-[#E6E4DF] rounded-2xl">
                    <table className="w-full min-w-[480px] text-left text-xs">
                      <thead className="bg-[#FBF9F5] border-b border-[#E6E2D8] text-[10px] uppercase tracking-wider text-[#57534E]">
                        <tr>
                          <th className="py-2.5 px-4 font-bold">Document Title</th>
                          <th className="py-2.5 px-4 font-bold">Format</th>
                          <th className="py-2.5 px-4 font-bold">Reference ID</th>
                          <th className="py-2.5 px-4 font-bold text-right">Severity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECE9E0]">
                        {p.documentsAnalyzed.map((doc, idx) => (
                          <tr key={idx} className="hover:bg-[#FBF9F5]/70">
                            <td className="py-2.5 px-4 font-semibold text-[#141413]">{doc.title}</td>
                            <td className="py-2.5 px-4 font-mono uppercase text-[#D9381E] font-semibold">
                              {doc.fileType}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-[#57534E]">{doc.id.slice(0, 12)}</td>
                            <td className="py-2.5 px-4 text-right">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF6F1] text-[#1F6E43] border border-[#C3DFCE]">
                                Verified
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Notice of Advisory Intent matching Reports & Insights.png */}
              <div className="p-4 rounded-2xl bg-[#F6F5F0] border border-[#E6E4DF] space-y-2 text-xs text-[#5C5B56]">
                <div className="font-heading font-bold text-[#1B1B1B]">Notice of Advisory Intent</div>
                {p.reviewNotes && (
                  <p className="text-[#1B1B1B]">
                    <strong>Reviewer Note:</strong> {p.reviewNotes}
                  </p>
                )}
                <p className="leading-relaxed">
                  {(p.limitations && p.limitations[0]) ||
                    'This automated comparative report and semantic extraction dossier are compiled strictly for human review and verification—not formal legal counsel.'}
                </p>
                <div className="text-[10px] font-mono text-[#7A7870] pt-1">
                  Report Ref: {selectedReport.id.slice(0, 12).toUpperCase()} &middot; {p.methodology}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center rounded-[24px] bg-white border border-[#E6E4DF] space-y-3 shadow-2xs">
              <FileCheck className="w-8 h-8 text-[#7A7870] mx-auto" />
              <h3 className="text-base font-heading font-bold text-[#1B1B1B]">No Report Selected</h3>
              <p className="text-xs text-[#5C5B56] max-w-sm mx-auto">
                Select a saved evidence report on the left or click Compile New Report to bundle comparisons, Excel stats, and citations.
              </p>
              <button
                type="button"
                onClick={() => setShowBuilderModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FF5A45] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Compile New Report</span>
              </button>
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
