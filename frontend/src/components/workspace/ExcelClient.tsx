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
  Zap,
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

const PIE_COLORS = ['#171614', '#C93B26', '#1D4ED8', '#1A6B4A', '#A15C07', '#0F766E'];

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
  const [rowFilter, setRowFilter] = useState<string>('');
  const [chartTypeOverride, setChartTypeOverride] = useState<
    'auto' | 'line' | 'bar' | 'donut' | 'scatter' | 'histogram'
  >('auto');
  const [uploadingSheet, setUploadingSheet] = useState<boolean>(false);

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

  const filteredPreviewRows = useMemo(() => {
    const rows = currentSheet?.previewRows || [];
    const q = rowFilter.trim().toLowerCase();
    if (!q) return rows.map((r, i) => ({ row: r, originalIndex: i }));
    return rows
      .map((r, i) => ({ row: r, originalIndex: i }))
      .filter(({ row }) => row.some((cell) => String(cell ?? '').toLowerCase().includes(q)));
  }, [currentSheet, rowFilter]);

  const primaryChartSpec = activeAnalysis?.chart_specs?.[0] || null;
  const activeChartType = chartTypeOverride === 'auto' ? primaryChartSpec?.type || 'line' : chartTypeOverride;

  const handleDirectUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingSheet(true);
    setError(null);
    try {
      const res = await api.documents.uploadFile(file);
      if (res.job?.id) {
        await api.jobs.pollUntilComplete(res.job.id, 700, 40).catch(() => {});
      }
      await Promise.all([refreshDocuments(), refreshQuotas()]);
      if (res.document?.id) {
        setSelectedDocId(res.document.id);
      }
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Unable to upload spreadsheet.');
    } finally {
      setUploadingSheet(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Intake & Export Action Strip matching DocxCheck — Document Studio (Excel Intelligence).png */}
      <div className="p-4 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FAF9F5] border border-[#E6E4DF] hover:border-[#1B1B1B] text-xs font-semibold text-[#1B1B1B] cursor-pointer transition-colors shrink-0">
            <UploadCloud className="w-3.5 h-3.5 text-[#FF5A45]" />
            <span>{uploadingSheet ? 'Uploading...' : '+ Upload XLSX / CSV'}</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => handleDirectUpload(e.target.files)}
            />
          </label>

          <select
            aria-label="Select spreadsheet document"
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            disabled={analyzing}
            className="px-3.5 py-2 rounded-full border border-[#E6E4DF] bg-[#FFF8EB] text-xs font-semibold text-[#1B1B1B] min-w-[210px] max-w-xs"
          >
            <option value="">-- Choose spreadsheet from workspace --</option>
            {spreadsheetDocs.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title} ({doc.fileType?.toUpperCase() || 'FILE'})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleStartAnalysis}
            disabled={!selectedDocId || analyzing}
            title={!selectedDocId ? 'Upload or pick an XLSX/CSV workbook first' : 'Run deterministic spreadsheet audit'}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#171614] hover:bg-black text-white text-xs font-semibold disabled:opacity-45 transition-colors"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-[#C93B26] fill-current" />}
            <span>{analyzing ? 'Analyzing...' : 'Run Analysis'}</span>
          </button>
          {!selectedDocId && (
            <span className="text-[11px] text-[#525049]">
              Choose or upload an XLSX/CSV file to inspect.
            </span>
          )}

          {quotas && (
            <span className="text-[11px] font-mono text-[#57534E] bg-[#F3F0E8] px-3 py-1.5 rounded-full border border-[#E6E2D8] tabular-nums">
              Pure-JS &middot; {quotas.usage.excelAnalyses ?? 0} audits today
            </span>
          )}
        </div>

        {activeAnalysis && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(['csv', 'xlsx', 'json'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => handleExport(fmt)}
                disabled={!!exportingFormat}
                className="px-3 py-1.5 rounded-full bg-[#FAF9F5] hover:bg-[#F0EFEB] border border-[#E6E4DF] text-xs font-semibold uppercase text-[#1B1B1B] inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3 text-[#FF5A45]" />
                <span>{fmt}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Live Progress / Error Banner */}
      {analyzing && (
        <div className="p-3.5 rounded-2xl bg-white border border-[#E6E4DF] flex items-center justify-between text-xs text-[#5C5B56]">
          <div className="flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5A45]" />
            <span>{jobProgressStage || 'Computing deterministic column statistics & anomaly bounds...'}</span>
          </div>
          <span className="font-mono text-[#1B1B1B]">Worker Stage Active</span>
        </div>
      )}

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

      {/* Main Analysis Display matching DocxCheck — Document Studio (Excel Intelligence).png */}
      {activeAnalysis ? (
        <div className="space-y-6">
          {/* 4 KPI Cards Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C5B56]">
                <span>Total Rows</span>
                <span className="p-1.5 rounded-lg bg-[#F0EFEB] text-[#1B1B1B]">
                  <Table className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1B1B1B] font-heading tabular-nums">
                {(stats?.totalRowCount ?? 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-[#7A7870] font-mono">
                Across {stats?.totalSheets ?? 1} sheet{(stats?.totalSheets ?? 1) > 1 ? 's' : ''}
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C5B56]">
                <span>Flagged Anomalies</span>
                <span className="px-2 py-0.5 rounded-full bg-[#FFE9E5] text-[#C63623] text-[10px] font-semibold lowercase">
                  flagged
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#C63623] font-heading tabular-nums">
                {stats?.totalAnomaliesCount ?? 0} Outliers
              </div>
              <div className="text-[11px] text-[#7A7870]">
                IQR &amp; 3&sigma; statistical deviations
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#525049]">
                <span>Numeric Columns</span>
                <BarChart3 className="w-4 h-4 text-[#1D4ED8]" />
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1B1B1B] font-heading tabular-nums">
                {currentSheet?.columns.filter((c) => c.inferredType === 'numeric').length ?? 0}
              </div>
              <div className="text-[11px] text-[#7A7870]">
                Of {currentSheet?.columnCount ?? 0} sheet columns
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C5B56]">
                <span>Duplicate Rows</span>
                <span className="px-2 py-0.5 rounded-full bg-[#F0EFEB] text-[#5C5B56] text-[10px] font-semibold lowercase">
                  detected
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1B1B1B] font-heading tabular-nums">
                {currentSheet?.duplicateRowsCount ?? 0} Matches
              </div>
              <div className="text-[11px] text-[#7A7870]">
                Deterministic row verification
              </div>
            </div>
          </div>

          {/* Sheet Selector Tabs */}
          {stats?.sheets && stats.sheets.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {stats.sheets.map((s, idx) => (
                <button
                  key={s.sheetName}
                  type="button"
                  onClick={() => setSelectedSheetIndex(idx)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedSheetIndex === idx
                      ? 'bg-[#1B1B1B] text-white'
                      : 'bg-white border border-[#E6E4DF] text-[#5C5B56] hover:text-[#1B1B1B]'
                  }`}
                >
                  {s.sheetName} ({s.rowCount.toLocaleString()} rows)
                </button>
              ))}
            </div>
          )}

          {/* Middle 2-Column Interactive Layout matching DocxCheck — Document Studio (Excel Intelligence).png */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left (7 cols): Interactive Data Grid Preview + Filter + Inline Highlighted Anomalies */}
            <div className="lg:col-span-7 rounded-[24px] bg-white border border-[#E6E4DF] p-5 shadow-2xs space-y-4 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#C63623]" />
                  <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">
                    Interactive Data Grid Preview &mdash; {currentSheet?.sheetName || 'Sheet1'}
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-[#7A7870]">
                  {filteredPreviewRows.length} rows shown
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7A7870] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={rowFilter}
                  onChange={(e) => setRowFilter(e.target.value)}
                  placeholder="Filter rows or formulas..."
                  className="w-full pl-9 pr-4 py-2 rounded-full bg-[#F6F5F0] border border-[#E6E4DF] text-xs text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none focus:border-[#1B1B1B]"
                />
              </div>

              {currentSheet?.previewRows && currentSheet.previewRows.length > 0 ? (
                <div className="overflow-x-auto max-h-[430px] border border-[#ECEAE2] rounded-2xl">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#E6E4DF] z-10">
                      <tr>
                        <th className="py-2.5 px-3 font-mono text-[#7A7870]">#</th>
                        {currentSheet.headers.map((h, i) => {
                          const colMeta = currentSheet.columns[i];
                          return (
                            <th key={i} className="py-2.5 px-3 font-semibold text-[#1B1B1B] whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-mono text-[#7A7870]">
                                  [{colMeta?.columnLetter || i + 1}]
                                </span>
                                <span>{h || `Col ${i + 1}`}</span>
                                {colMeta?.inferredType && (
                                  <span className="px-1.5 py-0.2 rounded bg-[#ECEAE2] text-[9px] font-mono font-normal text-[#5C5B56]">
                                    {colMeta.inferredType}
                                  </span>
                                )}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2] font-mono">
                      {filteredPreviewRows.map(({ row, originalIndex }) => {
                        const rowAnomalies = anomaliesForCurrentSheet.filter((a) =>
                          row.some((_, cIdx) => {
                            const colLetter = currentSheet.columns[cIdx]?.columnLetter || '';
                            return a.cell === `${colLetter}${originalIndex + 2}`;
                          })
                        );
                        return (
                          <React.Fragment key={originalIndex}>
                            <tr className={rowAnomalies.length > 0 ? 'bg-[#FFF0ED]/65' : 'hover:bg-[#FAF9F5]'}>
                              <td className="py-2.5 px-3 text-[#7A7870] font-semibold">{originalIndex + 1}</td>
                              {row.map((cellVal, colIdx) => {
                                const colLetter = currentSheet.columns[colIdx]?.columnLetter || '';
                                const cellRef = `${colLetter}${originalIndex + 2}`;
                                const cellAnomaly = anomaliesForCurrentSheet.find((a) => a.cell === cellRef);
                                return (
                                  <td key={colIdx} className="py-2.5 px-3 text-[#1B1B1B] whitespace-nowrap">
                                    {cellAnomaly ? (
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#D9381E] text-white font-bold">
                                        <span>{cellVal !== null && cellVal !== undefined ? String(cellVal) : ''}</span>
                                        {cellAnomaly.zScore !== undefined && (
                                          <span className="px-1.5 py-0.2 rounded-full bg-white text-[#D9381E] text-[9px]">
                                            Z: {cellAnomaly.zScore.toFixed(1)}
                                          </span>
                                        )}
                                      </span>
                                    ) : (
                                      <span>{cellVal !== null && cellVal !== undefined ? String(cellVal) : ''}</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                            {rowAnomalies.length > 0 && (
                              <tr className="bg-[#FAF9F5]">
                                <td colSpan={currentSheet.headers.length + 1} className="px-4 py-2.5 font-sans">
                                  <div className="p-2.5 rounded-xl bg-white border border-[#FAC6BE] text-[11px] flex items-start gap-2">
                                    <AlertTriangle className="w-3.5 h-3.5 text-[#C63623] shrink-0 mt-0.5" />
                                    <div>
                                      <span className="font-bold text-[#C63623] font-mono">{rowAnomalies[0].cell}</span>
                                      <span className="text-[#5C5B56]">
                                        {' '}&middot; {rowAnomalies[0].type} (Expected {rowAnomalies[0].expectedRange || 'normal distribution'})
                                      </span>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-[#7A7870]">No preview rows available for this sheet.</div>
              )}
            </div>

            {/* Right (5 cols): Multi-Series Plot + AI Explanation Card */}
            <div className="lg:col-span-5 space-y-5 min-w-0">
              {/* Plot Card */}
              <div className="rounded-[24px] bg-white border border-[#E6E4DF] p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#C63623]" />
                    <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">
                      {primaryChartSpec?.title || 'Multi-Series Trend & Anomaly Plot'}
                    </h3>
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-full bg-[#F0EFEB] border border-[#E6E4DF] overflow-x-auto max-w-full">
                  {(['auto', 'line', 'bar', 'donut', 'scatter', 'histogram'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setChartTypeOverride(t)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize whitespace-nowrap transition-colors ${
                        chartTypeOverride === t ? 'bg-[#1B1B1B] text-white' : 'text-[#5C5B56] hover:text-[#1B1B1B]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {primaryChartSpec && isMounted ? (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {activeChartType === 'line' ? (
                        <LineChart data={primaryChartSpec.data}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                          <XAxis dataKey="x" stroke="#5C5B56" fontSize={10} />
                          <YAxis stroke="#5C5B56" fontSize={10} />
                          <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                          <Line type="monotone" dataKey="y" stroke="#D9381E" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                        </LineChart>
                      ) : activeChartType === 'bar' || activeChartType === 'histogram' ? (
                        <BarChart data={primaryChartSpec.data}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                          <XAxis dataKey="x" stroke="#5C5B56" fontSize={10} />
                          <YAxis stroke="#5C5B56" fontSize={10} />
                          <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                          <Bar dataKey="y" fill={activeChartType === 'bar' ? '#1D4ED8' : '#171614'} radius={[5, 5, 0, 0]} />
                        </BarChart>
                      ) : activeChartType === 'donut' ? (
                        <PieChart>
                          <Tooltip contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                          <Pie data={primaryChartSpec.data} dataKey="y" nameKey="x" innerRadius={42} outerRadius={72} paddingAngle={3}>
                            {primaryChartSpec.data.map((_, index) => (
                              <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                        </PieChart>
                      ) : (
                        <ScatterChart>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                          <XAxis type="number" dataKey="x" stroke="#5C5B56" fontSize={10} />
                          <YAxis type="number" dataKey="y" stroke="#5C5B56" fontSize={10} />
                          <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: '#1B1B1B', color: '#fff', borderRadius: '12px' }} />
                          <Scatter name={primaryChartSpec.title} data={primaryChartSpec.data} fill="#85CDAE" />
                        </ScatterChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-44 flex items-center justify-center text-xs text-[#7A7870]">
                    No numeric series available for charting.
                  </div>
                )}
              </div>

              {/* AI Explanation of Verified Metrics Card */}
              <div className="rounded-[24px] bg-white border border-[#E6E4DF] p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#1F7A54]" />
                    <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">
                      AI Explanation of Verified Metrics
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#85CDAE]/25 text-[#1F7A54] font-semibold">
                    Zero LLM Math
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-xs leading-relaxed text-[#1B1B1B] whitespace-pre-line">
                  {activeAnalysis.ai_explanation?.summaryText ||
                    'Deterministic math stats computed cleanly across sheet columns.'}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    href="/workspace"
                    className="text-xs font-semibold text-[#C63623] hover:text-[#FF5A45] inline-flex items-center gap-1"
                  >
                    <span>Ask AI about this sheet</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href="/workspace/reports"
                    className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#F0EFEB] hover:bg-[#ECEAE2] text-xs font-semibold text-[#1B1B1B] transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Generate Excel Audit Report</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>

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
                                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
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
                <table className="w-full min-w-[680px] text-left text-xs font-mono">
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
                <table className="w-full min-w-[680px] text-left text-xs font-mono">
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
