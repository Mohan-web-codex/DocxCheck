'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, FileSpreadsheet, Loader2, Play } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, SpreadsheetAnalysis } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const ExcelClient: React.FC = () => {
  const { documents } = useWorkspace();
  const sheetDocs = documents.filter((d) => ['xlsx', 'csv'].includes((d.fileType || '').toLowerCase()));
  const [selectedDocId, setSelectedDocId] = useState('');
  const [running, setRunning] = useState(false);
  const [analysis, setAnalysis] = useState<SpreadsheetAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sheetDocs.length > 0 && !selectedDocId) {
      setSelectedDocId(sheetDocs[0].id);
    }
  }, [sheetDocs, selectedDocId]);

  useEffect(() => {
    api.spreadsheets.list(5, 0).then((r) => {
      if (r.analyses?.[0]) setAnalysis(r.analyses[0]);
    }).catch(() => {});
  }, []);

  const handleAnalyze = async () => {
    if (!selectedDocId) {
      setError('Upload or select a CSV/XLSX workbook first.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const res = await api.spreadsheets.analyze({ documentId: selectedDocId });
      await api.jobs.pollUntilComplete(res.job.id, 600, 45);
      const fresh = await api.spreadsheets.get(res.analysis.id);
      setAnalysis(fresh.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setRunning(false);
    }
  };

  const sheet = analysis?.deterministic_stats?.sheets?.[0];
  const outliers = analysis?.anomalies || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E2D8] text-xs font-semibold"
          >
            <option value="">Select CSV / XLSX...</option>
            {sheetDocs.map((d) => (
              <option key={d.id} value={d.id}>{d.title}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D9381E] text-white text-xs font-semibold disabled:opacity-50"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Analyze Workbook</span>
          </button>
        </div>
        <span className="text-[11px] font-mono text-[#57534E]">Deterministic Pure-JS Engine</span>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'SHEET ROWS', val: sheet ? String(sheet.rowCount) : '0' },
          { label: 'COLUMNS', val: sheet ? String(sheet.columnCount) : '0' },
          { label: 'MISSING CELLS', val: sheet ? String(sheet.columns.reduce((s, c) => s + (c.missingCount || 0), 0)) : '0' },
          { label: 'DUPLICATE ROWS', val: sheet ? String(sheet.duplicateRowsCount || 0) : '0' },
        ].map((k) => (
          <div key={k.label} className="editorial-card p-4 space-y-1">
            <div className="text-[10px] font-mono font-bold text-[#57534E]">{k.label}</div>
            <div className="text-2xl font-heading font-bold tabular-nums text-[#141413]">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-5 items-start">
        <div className="editorial-card p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-heading font-bold text-[#141413]">
            <FileSpreadsheet className="w-4 h-4 text-[#D9381E]" />
            <span>Interactive Data Grid Preview &mdash; {sheet?.sheetName || 'Sheet 1'}</span>
          </div>
          <div className="overflow-x-auto border border-[#E6E2D8] rounded-xl">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="bg-[#F3F0E8] border-b border-[#E6E2D8] text-[10px] font-mono text-[#57534E]">
                <tr>
                  {(sheet?.columns || []).map((c) => (
                    <th key={c.columnIndex} className="py-2.5 px-3 font-bold whitespace-nowrap">
                      [{c.columnLetter}] {c.headerName} <span className="ml-1 px-1.5 py-0.5 rounded bg-white border border-[#E6E2D8]">{c.inferredType}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9E0] font-mono tabular-nums">
                {(sheet?.previewRows || []).slice(0, 8).map((row, ri) => (
                  <tr key={ri} className="hover:bg-[#FBF9F5]">
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-2 px-3 whitespace-nowrap text-[#141413]">
                        {String(cell ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {outliers.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#141413] space-y-1">
              <div className="font-bold text-[#D9381E]">Statistical Outlier Detected (z-score)</div>
              {outliers.slice(0, 3).map((o, i) => (
                <div key={i} className="font-mono text-[11px]">
                  {o.sheet}!{o.cell} (Row {o.row}): {o.type} &middot; z-score {o.zScore.toFixed(2)} (expected {o.expectedRange})
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="editorial-card p-5 space-y-4">
          <div className="text-sm font-heading font-bold text-[#141413]">Multi-Series Trend &amp; Anomaly Plot</div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={(sheet?.columns || [])
                  .filter((c) => c.stats)
                  .slice(0, 6)
                  .map((c) => ({ name: c.headerName, avg: Math.round(c.stats?.average || 0) }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F0E8" />
                <XAxis dataKey="name" fontSize={10} stroke="#57534E" />
                <YAxis fontSize={10} stroke="#57534E" />
                <Tooltip />
                <Bar dataKey="avg" fill="#D9381E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
