'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Info,
  Layers,
  LineChart as LineChartIcon,
  Loader2,
  Lock,
  PieChart as PieChartIcon,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Table,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, ApiError, ChartSpec, SpreadsheetAnalysis, SpreadsheetAnomaly } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const PIE_COLORS = ['#1B1B1B', '#FF5A45', '#9D92F4', '#85CDAE', '#EAB308', '#06B6D4'];

export const ExcelClient: React.FC = () => {
  const {
    authStatus,
    quotas,
    documents,
    documentsLoading,
    refreshDocuments,
    refreshQuotas,
  } = useWorkspace();

  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [activeAnalysis, setActiveAnalysis] = useState<SpreadsheetAnalysis | null>(null);
  const [analysesList, setAnalysesList] = useState<SpreadsheetAnalysis[]>([]);
  const [analysesLoading, setAnalysesLoading] = useState<boolean>(true);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgressStage, setJobProgressStage] = useState<string>('');
  const [selectedSheetIndex, setSelectedSheetIndex] = useState<number>(0);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Filter spreadsheet-capable documents
  const spreadsheetDocs = useMemo(() => {
    return documents.filter((doc) => {
      const ext = (doc.fileType || doc.title || '').toLowerCase().split('.').pop();
      return ext === 'xlsx' || ext === 'csv' || ext === 'xls';
    });
  }, [documents]);

  // Load existing analyses
  const loadAnalyses = useCallback(async () => {
    setAnalysesLoading(true);
    try {
      const res = await api.spreadsheets.list(20, 0);
      setAnalysesList(res.analyses || []);
      if (res.analyses?.length > 0 && !activeAnalysis) {
        setActiveAnalysis(res.analyses[0]);
      }
    } catch (err: any) {
      console.warn('Failed to load spreadsheet analyses list:', err);
    } finally {
      setAnalysesLoading(false);
    }
  }, [activeAnalysis]);

  useEffect(() => {
    loadAnalyses();
  }, [loadAnalyses]);

  // Poll active analysis job
  useEffect(() => {
    if (!activeJobId) return;

    let cancelled = false;
    const interval = setInterval(async () => {
      try {
        const job = await api.jobs.get(activeJobId);
        if (cancelled) return;

        setJobProgressStage(job.stage || job.progress?.stage || job.status);

        if (job.status === 'completed' || job.status === 'succeeded') {
          clearInterval(interval);
          setActiveJobId(null);
          setAnalyzing(false);
          await refreshQuotas();
          await loadAnalyses();

          // If target resource is populated, fetch it
          if (job.targetResource?.id) {
            const fresh = await api.spreadsheets.get(job.targetResource.id);
            setActiveAnalysis(fresh.analysis);
          }
        } else if (job.status === 'failed' || job.status === 'cancelled') {
          clearInterval(interval);
          setActiveJobId(null);
          setAnalyzing(false);
          setError(job.errorMessage || 'Analysis failed');
        }
      } catch (err: any) {
        console.warn('Job polling error:', err);
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeJobId, loadAnalyses, refreshQuotas]);

  const handleStartAnalysis = async () => {
    if (!selectedDocId) return;
    setError(null);
    setAnalyzing(true);
    setJobProgressStage('Queuing deterministic spreadsheet analysis...');

    try {
      const res = await api.spreadsheets.analyze({
        documentId: selectedDocId,
        analysisType: 'full',
      });
      if (res.job?.id) {
        setActiveJobId(res.job.id);
      } else if (res.analysis) {
        setActiveAnalysis(res.analysis);
        setAnalyzing(false);
        await loadAnalyses();
      }
    } catch (err: any) {
      setAnalyzing(false);
      if (err instanceof ApiError && err.code === 'QUOTA_EXCEEDED') {
        setError(`Quota limit reached: ${err.message}. Link account for higher limits.`);
      } else {
        setError(err.message || 'Failed to start spreadsheet analysis');
      }
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx' | 'json') => {
    if (!activeAnalysis?.id) return;
    setExportingFormat(format);
    try {
      const blobOrText = await api.spreadsheets.exportReport(activeAnalysis.id, format);
      const blob = typeof blobOrText === 'string' ? new Blob([blobOrText], { type: 'text/plain' }) : blobOrText;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `excel_analysis_${activeAnalysis.id.slice(0, 8)}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      setError(err.message || 'Export failed');
    } finally {
      setExportingFormat(null);
    }
  };

  const currentSheet = useMemo(() => {
    if (!activeAnalysis?.deterministic_stats?.sheets) return null;
    return activeAnalysis.deterministic_stats.sheets[selectedSheetIndex] || activeAnalysis.deterministic_stats.sheets[0];
  }, [activeAnalysis, selectedSheetIndex]);

  const anomaliesForCurrentSheet = useMemo(() => {
    if (!activeAnalysis?.anomalies || !currentSheet) return [];
    return activeAnalysis.anomalies.filter((a) => a.sheet === currentSheet.sheetName);
  }, [activeAnalysis, currentSheet]);

  const stats = activeAnalysis?.deterministic_stats;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0EFEB] text-[#1B1B1B]">
              <FileSpreadsheet className="w-5 h-5 text-[#FF5A45]" />
            </span>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#1B1B1B] font-display">
              Excel & Tabular Intelligence
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#1B1B1B]/70">
            Deterministic mathematical analysis, anomaly detection, chart-ready specs, and formula-injection safe exports.
          </p>
        </div>

        {/* Security & Quota Pill */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#85CDAE]/20 border border-[#85CDAE]/40 text-xs font-medium text-[#1B1B1B]">
            <ShieldCheck className="w-4 h-4 text-[#85CDAE]" />
            <span>Pure-JS Sandbox · Macros Disabled · VBA Stripped</span>
          </div>
          {quotas && (
            <div className="text-xs text-[#1B1B1B]/60 font-mono bg-[#F0EFEB] px-3 py-1.5 rounded-full border border-black/5">
              Daily Limit: {quotas.usage.excelAnalyses ?? 0} / {quotas.policy.dailyExcelLimit ?? 2}
            </div>
          )}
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

      {/* Ingestion & Launch Bar */}
      <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-1 max-w-xl">
            <label className="block text-xs font-semibold text-[#1B1B1B]/80 uppercase tracking-wider mb-2">
              Select Spreadsheet or CSV Document
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                disabled={analyzing}
                className="w-full px-4 py-2.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-sm text-[#1B1B1B] focus:outline-none focus:ring-2 focus:ring-[#1B1B1B]"
              >
                <option value="">-- Choose a spreadsheet from library --</option>
                {spreadsheetDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.fileType?.toUpperCase() || 'FILE'})
                  </option>
                ))}
              </select>
              <Link
                href="/workspace/library"
                className="shrink-0 p-2.5 rounded-xl bg-[#F0EFEB] hover:bg-black/10 text-[#1B1B1B] transition-colors"
                title="Upload new file in Library"
              >
                <UploadCloud className="w-5 h-5" />
              </Link>
            </div>
            {spreadsheetDocs.length === 0 && !documentsLoading && (
              <p className="mt-1.5 text-xs text-[#FF5A45]">
                No XLSX or CSV files found in workspace. Upload one in{' '}
                <Link href="/workspace/library" className="underline font-semibold">
                  Library
                </Link>
                .
              </p>
            )}
          </div>

          <div className="flex items-end gap-3">
            <button
              onClick={handleStartAnalysis}
              disabled={!selectedDocId || analyzing}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-sm font-semibold transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <BarChart3 className="w-4 h-4" />
                  <span>Run Deterministic Analysis</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Live Progress Indicator */}
        {analyzing && (
          <div className="pt-2 border-t border-black/5 flex items-center justify-between text-xs text-[#1B1B1B]/70">
            <div className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5A45]" />
              <span>{jobProgressStage || 'Computing exact column statistics & Pearson correlation matrix...'}</span>
            </div>
            <span className="font-mono text-[#1B1B1B]/50">Worker Stage Active</span>
          </div>
        )}
      </div>

      {/* Main Analysis Display */}
      {activeAnalysis ? (
        <div className="space-y-8">
          {/* Top Bar with Document Title & Exports */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-[#F0EFEB] border border-black/5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#1B1B1B]/60">Analyzed Document:</span>
                <span className="text-sm font-bold text-[#1B1B1B]">
                  {activeAnalysis.document_title || 'Spreadsheet Dataset'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white text-[11px] font-mono border border-black/5">
                  ID: {activeAnalysis.id.slice(0, 8)}
                </span>
              </div>
              <p className="text-xs text-[#1B1B1B]/60 mt-0.5">
                Completed {new Date(activeAnalysis.created_at).toLocaleString()} · No LLM Math Invoked
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-[#1B1B1B]/70 mr-1 font-medium">Safe Export:</span>
              <button
                onClick={() => handleExport('csv')}
                disabled={!!exportingFormat}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF9F5] border border-black/10 text-xs font-semibold text-[#1B1B1B] shadow-2xs transition-colors flex items-center gap-1.5"
                title="CSV with formula injection neutralization"
              >
                <Download className="w-3.5 h-3.5 text-[#85CDAE]" />
                <span>CSV</span>
              </button>
              <button
                onClick={() => handleExport('xlsx')}
                disabled={!!exportingFormat}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF9F5] border border-black/10 text-xs font-semibold text-[#1B1B1B] shadow-2xs transition-colors flex items-center gap-1.5"
                title="Pure-JS formatted XLSX workbook"
              >
                <Download className="w-3.5 h-3.5 text-[#9D92F4]" />
                <span>XLSX</span>
              </button>
              <button
                onClick={() => handleExport('json')}
                disabled={!!exportingFormat}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF9F5] border border-black/10 text-xs font-semibold text-[#1B1B1B] shadow-2xs transition-colors flex items-center gap-1.5"
                title="Structured JSON analysis"
              >
                <Download className="w-3.5 h-3.5 text-[#FF5A45]" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-xs text-[#1B1B1B]/60 font-medium">
                <span>Total Row Count</span>
                <Table className="w-4 h-4 text-[#1B1B1B]/40" />
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#1B1B1B] font-display">
                {(stats?.totalRowCount ?? 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-[#1B1B1B]/50 font-mono">
                Across {stats?.totalSheets ?? 1} sheet{(stats?.totalSheets ?? 1) > 1 ? 's' : ''}
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-xs text-[#1B1B1B]/60 font-medium">
                <span>Flagged Anomalies</span>
                <AlertTriangle className="w-4 h-4 text-[#FF5A45]" />
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#FF5A45] font-display">
                {stats?.totalAnomaliesCount ?? 0}
              </div>
              <div className="text-[11px] text-[#1B1B1B]/50">
                Outliers, formula errors & 3σ deviations
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-xs text-[#1B1B1B]/60 font-medium">
                <span>Numeric Columns</span>
                <BarChart3 className="w-4 h-4 text-[#9D92F4]" />
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#1B1B1B] font-display">
                {currentSheet?.columns.filter((c) => c.inferredType === 'numeric').length ?? 0}
              </div>
              <div className="text-[11px] text-[#1B1B1B]/50">
                Out of {currentSheet?.columnCount ?? 0} total columns in sheet
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-xs text-[#1B1B1B]/60 font-medium">
                <span>Duplicate Rows</span>
                <Layers className="w-4 h-4 text-[#85CDAE]" />
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#1B1B1B] font-display">
                {currentSheet?.duplicateRowsCount ?? 0}
              </div>
              <div className="text-[11px] text-[#1B1B1B]/50">
                Exact row duplicates detected
              </div>
            </div>
          </div>

          {/* Sheet Selector Tabs */}
          {stats?.sheets && stats.sheets.length > 1 && (
            <div className="flex items-center gap-2 border-b border-black/10 pb-2 overflow-x-auto">
              <span className="text-xs font-semibold text-[#1B1B1B]/60 uppercase tracking-wider mr-2">Sheets:</span>
              {stats.sheets.map((s, idx) => (
                <button
                  key={s.sheetName}
                  onClick={() => setSelectedSheetIndex(idx)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                    selectedSheetIndex === idx
                      ? 'bg-[#1B1B1B] text-white shadow-sm'
                      : 'bg-white text-[#1B1B1B]/70 hover:bg-[#F0EFEB]'
                  }`}
                >
                  {s.sheetName} ({s.rowCount.toLocaleString()} rows)
                </button>
              ))}
            </div>
          )}

          {/* Grounded AI Explanation Banner */}
          {activeAnalysis.ai_explanation && (
            <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-[#9D92F4]/20 text-[#1B1B1B]">
                    <ShieldCheck className="w-4 h-4 text-[#9D92F4]" />
                  </span>
                  <h3 className="text-base font-bold text-[#1B1B1B] font-display">
                    Grounded Tabular Insights & Commentary
                  </h3>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[#85CDAE]/20 text-[#1B1B1B]">
                  100% Deterministic Math Grounding
                </span>
              </div>
              <p className="text-sm text-[#1B1B1B]/80 leading-relaxed whitespace-pre-line">
                {activeAnalysis.ai_explanation.summaryText}
              </p>
            </div>
          )}

          {/* Interactive Charts Section (Recharts) */}
          {activeAnalysis.chart_specs && activeAnalysis.chart_specs.length > 0 && isMounted && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#FF5A45]" />
                  <h3 className="text-lg font-bold text-[#1B1B1B] font-display">
                    Interactive Data Visualizations
                  </h3>
                </div>
                <span className="text-xs text-[#1B1B1B]/50 font-mono">
                  {activeAnalysis.chart_specs.length} Auto-Generated Chart Spec{activeAnalysis.chart_specs.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {activeAnalysis.chart_specs.map((spec) => (
                  <div
                    key={spec.id}
                    className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-[#1B1B1B]">{spec.title}</h4>
                        <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F0EFEB] font-mono text-[#1B1B1B]/70">
                          {spec.type}
                        </span>
                      </div>
                      <p className="text-xs text-[#1B1B1B]/50 mt-0.5">
                        Range: {spec.sheetRange} · Units: {spec.units || 'value'}
                      </p>
                    </div>

                    <div className="h-64 w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        {spec.type === 'line' ? (
                          <LineChart data={spec.data}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                            <XAxis dataKey="x" stroke="#1B1B1B" fontSize={11} />
                            <YAxis stroke="#1B1B1B" fontSize={11} />
                            <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                            <Legend wrapperStyle={{ fontSize: '11px' }} />
                            <Line type="monotone" dataKey="y" stroke="#FF5A45" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                          </LineChart>
                        ) : spec.type === 'bar' ? (
                          <BarChart data={spec.data}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                            <XAxis dataKey="x" stroke="#1B1B1B" fontSize={11} />
                            <YAxis stroke="#1B1B1B" fontSize={11} />
                            <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                            <Legend wrapperStyle={{ fontSize: '11px' }} />
                            <Bar dataKey="y" fill="#9D92F4" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        ) : spec.type === 'donut' ? (
                          <PieChart>
                            <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                            <Legend wrapperStyle={{ fontSize: '11px' }} />
                            <Pie
                              data={spec.data}
                              dataKey="y"
                              nameKey="x"
                              innerRadius={50}
                              outerRadius={80}
                              paddingAngle={4}
                            >
                              {spec.data.map((_, index) => (
                                <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                              ))}
                            </Pie>
                          </PieChart>
                        ) : spec.type === 'scatter' ? (
                          <ScatterChart>
                            <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                            <XAxis type="number" dataKey="x" name={spec.xAxisLabel} stroke="#1B1B1B" fontSize={11} />
                            <YAxis type="number" dataKey="y" name={spec.yAxisLabel} stroke="#1B1B1B" fontSize={11} />
                            <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                            <Scatter name={spec.title} data={spec.data} fill="#85CDAE" />
                          </ScatterChart>
                        ) : (
                          /* histogram */
                          <BarChart data={spec.data}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                            <XAxis dataKey="x" stroke="#1B1B1B" fontSize={11} />
                            <YAxis stroke="#1B1B1B" fontSize={11} />
                            <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                            <Bar dataKey="y" fill="#1B1B1B" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Deterministic Column Statistics Table */}
          {currentSheet && (
            <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#1B1B1B] font-display">
                    Deterministic Column Statistics ({currentSheet.sheetName})
                  </h3>
                  <p className="text-xs text-[#1B1B1B]/60 mt-0.5">
                    Exact sums, averages, medians, standard deviations, and IQR outlier boundaries.
                  </p>
                </div>
                <span className="text-xs font-mono text-[#1B1B1B]/50">
                  {currentSheet.columns.length} columns inspected
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/10 text-[#1B1B1B]/60 uppercase tracking-wider font-semibold">
                      <th className="pb-3 pr-4">Col</th>
                      <th className="pb-3 pr-4">Header</th>
                      <th className="pb-3 pr-4">Type</th>
                      <th className="pb-3 pr-4">Count</th>
                      <th className="pb-3 pr-4">Missing</th>
                      <th className="pb-3 pr-4 text-right">Sum</th>
                      <th className="pb-3 pr-4 text-right">Mean</th>
                      <th className="pb-3 pr-4 text-right">Median</th>
                      <th className="pb-3 pr-4 text-right">StdDev</th>
                      <th className="pb-3 pr-4 text-right">Min / Max</th>
                      <th className="pb-3 text-right">Trend</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 font-mono">
                    {currentSheet.columns.map((col) => {
                      const s = col.stats;
                      return (
                        <tr key={col.columnIndex} className="hover:bg-[#FAF9F5]/80">
                          <td className="py-2.5 pr-4 font-bold text-[#1B1B1B]">{col.columnLetter}</td>
                          <td className="py-2.5 pr-4 font-sans font-medium text-[#1B1B1B]">
                            {col.headerName || `Column ${col.columnLetter}`}
                          </td>
                          <td className="py-2.5 pr-4 font-sans">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                col.inferredType === 'numeric'
                                  ? 'bg-[#9D92F4]/20 text-[#1B1B1B]'
                                  : col.inferredType === 'date'
                                  ? 'bg-[#85CDAE]/20 text-[#1B1B1B]'
                                  : 'bg-[#F0EFEB] text-[#1B1B1B]/70'
                              }`}
                            >
                              {col.inferredType}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-[#1B1B1B]/70">{col.totalCount.toLocaleString()}</td>
                          <td className="py-2.5 pr-4 text-[#1B1B1B]/70">
                            {col.missingPct > 0 ? (
                              <span className="text-[#FF5A45] font-semibold">{col.missingPct}%</span>
                            ) : (
                              '0%'
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-[#1B1B1B]">
                            {s ? s.sum.toLocaleString() : '—'}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-[#1B1B1B]">
                            {s ? s.average.toLocaleString() : '—'}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-[#1B1B1B]">
                            {s ? s.median.toLocaleString() : '—'}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-[#1B1B1B]">
                            {s ? s.stdDev.toLocaleString() : '—'}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-[#1B1B1B]/70">
                            {s ? `${s.min} .. ${s.max}` : '—'}
                          </td>
                          <td className="py-2.5 text-right font-sans">
                            {s?.growthRate !== null && s?.growthRate !== undefined ? (
                              s.growthRate > 0 ? (
                                <span className="inline-flex items-center text-xs text-[#85CDAE] font-semibold">
                                  <TrendingUp className="w-3.5 h-3.5 mr-0.5" />+{s.growthRate}%
                                </span>
                              ) : (
                                <span className="inline-flex items-center text-xs text-[#FF5A45] font-semibold">
                                  <TrendingDown className="w-3.5 h-3.5 mr-0.5" />{s.growthRate}%
                                </span>
                              )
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
            </div>
          )}

          {/* Anomalies & Outliers Table */}
          {anomaliesForCurrentSheet.length > 0 && (
            <div className="p-6 rounded-[22px] bg-white border border-[#FF5A45]/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-[#FF5A45]/10 text-[#FF5A45]">
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                  <h3 className="text-base font-bold text-[#1B1B1B] font-display">
                    Flagged Anomalies & Statistical Outliers ({anomaliesForCurrentSheet.length})
                  </h3>
                </div>
                <span className="text-xs text-[#1B1B1B]/60 font-mono">
                  Exact Sheet!Cell References
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-black/10 text-[#1B1B1B]/60 uppercase tracking-wider font-semibold font-sans">
                      <th className="pb-3 pr-4">Location</th>
                      <th className="pb-3 pr-4">Column</th>
                      <th className="pb-3 pr-4">Value</th>
                      <th className="pb-3 pr-4">Anomaly Type</th>
                      <th className="pb-3 pr-4">z-Score</th>
                      <th className="pb-3 pr-4">Expected Range</th>
                      <th className="pb-3 text-right">Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5">
                    {anomaliesForCurrentSheet.slice(0, 15).map((a, i) => (
                      <tr key={i} className="hover:bg-[#FF5A45]/5">
                        <td className="py-2.5 pr-4 font-bold text-[#FF5A45]">{a.cell}</td>
                        <td className="py-2.5 pr-4 font-sans text-[#1B1B1B]">{a.column}</td>
                        <td className="py-2.5 pr-4 font-bold text-[#1B1B1B]">{String(a.value)}</td>
                        <td className="py-2.5 pr-4 font-sans text-[#1B1B1B]/70">{a.type}</td>
                        <td className="py-2.5 pr-4 text-[#1B1B1B]">{a.zScore ? a.zScore.toFixed(2) : '—'}</td>
                        <td className="py-2.5 pr-4 text-[#1B1B1B]/60">{a.expectedRange || '—'}</td>
                        <td className="py-2.5 text-right font-sans">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              a.severity === 'high'
                                ? 'bg-[#FF5A45] text-white'
                                : a.severity === 'medium'
                                ? 'bg-[#FF5A45]/20 text-[#FF5A45]'
                                : 'bg-[#F0EFEB] text-[#1B1B1B]'
                            }`}
                          >
                            {a.severity}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pearson Correlation Matrix */}
          {currentSheet?.correlationMatrix && currentSheet.correlationMatrix.length > 0 && (
            <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#1B1B1B] font-display">
                    Pearson Correlation Matrix
                  </h3>
                  <p className="text-xs text-[#1B1B1B]/60 mt-0.5">
                    Pairwise linear correlation coefficients (r ∈ [-1, 1]) between numeric dimensions.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {currentSheet.correlationMatrix.map((pair, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-[#FAF9F5] border border-black/5 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#1B1B1B]">
                        {pair.columnA} <span className="text-[#1B1B1B]/40">×</span> {pair.columnB}
                      </div>
                      <div className="text-[11px] text-[#1B1B1B]/50 capitalize">{pair.strength} correlation</div>
                    </div>
                    <div
                      className={`text-sm font-mono font-bold px-2.5 py-1 rounded-lg ${
                        pair.pearsonR > 0.7
                          ? 'bg-[#85CDAE]/20 text-[#1B1B1B]'
                          : pair.pearsonR < -0.7
                          ? 'bg-[#FF5A45]/20 text-[#FF5A45]'
                          : 'bg-[#F0EFEB] text-[#1B1B1B]'
                      }`}
                    >
                      {pair.pearsonR > 0 ? `+${pair.pearsonR.toFixed(2)}` : pair.pearsonR.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Data Table Preview */}
          {currentSheet?.previewRows && currentSheet.previewRows.length > 0 && (
            <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#1B1B1B] font-display">
                    Raw Table Preview (First {currentSheet.previewRows.length} Rows)
                  </h3>
                  <p className="text-xs text-[#1B1B1B]/60 mt-0.5">
                    Cells highlighted in coral represent detected statistical anomalies.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 border border-black/5 rounded-xl">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="sticky top-0 bg-[#F0EFEB] border-b border-black/10">
                    <tr>
                      <th className="py-2 px-3 text-[#1B1B1B]/50">#</th>
                      {currentSheet.headers.map((h, i) => (
                        <th key={i} className="py-2 px-3 font-semibold text-[#1B1B1B]">
                          {h || `Col ${i + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5">
                    {currentSheet.previewRows.map((row, rowIdx) => (
                      <tr key={rowIdx} className="hover:bg-[#FAF9F5]">
                        <td className="py-2 px-3 text-[#1B1B1B]/40 font-sans">{rowIdx + 1}</td>
                        {row.map((cellVal, colIdx) => {
                          const colLetter = currentSheet.columns[colIdx]?.columnLetter || '';
                          const cellRef = `${colLetter}${rowIdx + 2}`;
                          const isAnomaly = anomaliesForCurrentSheet.some((a) => a.cell === cellRef);

                          return (
                            <td
                              key={colIdx}
                              className={`py-2 px-3 ${
                                isAnomaly
                                  ? 'bg-[#FF5A45]/15 text-[#FF5A45] font-bold border border-[#FF5A45]/40 rounded-sm'
                                  : 'text-[#1B1B1B]'
                              }`}
                            >
                              {cellVal !== null && cellVal !== undefined ? String(cellVal) : ''}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : analysesLoading ? (
        <div className="p-12 text-center rounded-[22px] bg-white border border-black/5 space-y-3">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#FF5A45]" />
          <p className="text-sm text-[#1B1B1B]/60">Loading spreadsheet analyses...</p>
        </div>
      ) : (
        <div className="p-12 text-center rounded-[22px] bg-white border border-black/5 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F0EFEB] flex items-center justify-center mx-auto text-[#FF5A45]">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1B1B1B] font-display">No Spreadsheet Analyzed Yet</h3>
            <p className="text-xs text-[#1B1B1B]/60 max-w-md mx-auto mt-1">
              Select an uploaded Excel workbook (.xlsx) or CSV file from above and run deterministic analysis to generate statistics, charts, and anomaly reports.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
