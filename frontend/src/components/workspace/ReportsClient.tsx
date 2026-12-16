'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Download, FileBarChart, Loader2, Plus } from 'lucide-react';
import { api, EvidenceReport } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const ReportsClient: React.FC = () => {
  const { documents } = useWorkspace();
  const [reports, setReports] = useState<EvidenceReport[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    try {
      const res = await api.reports.list(undefined, 30, 0);
      setReports(res.reports || []);
      if (res.reports?.[0] && !selectedId) {
        setSelectedId(res.reports[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports');
    }
  }, [selectedId]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleCompile = async () => {
    setCreating(true);
    setError(null);
    try {
      const res = await api.reports.create({
        title: `Evidence Dossier (${new Date().toLocaleDateString()})`,
        reportType: 'comparison_audit',
        sourceDocumentIds: documents.slice(0, 4).map((d) => d.id),
      });
      await loadReports();
      setSelectedId(res.report.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compile report');
    } finally {
      setCreating(false);
    }
  };

  const selected = reports.find((r) => r.id === selectedId) || reports[0] || null;
  const payload = selected?.report_payload;

  return (
    <div className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold text-[#141413]">Reports &amp; Insights</h1>
          <p className="text-xs text-[#57534E]">Compiled evidence dossiers with multi-format exports.</p>
        </div>
        <button
          type="button"
          onClick={handleCompile}
          disabled={creating}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#D9381E] text-white text-xs font-semibold self-start sm:self-auto"
        >
          {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          <span>Compile New Report</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
        {/* Saved Reports Master List */}
        <div className="editorial-card p-4 space-y-2.5">
          <div className="text-xs font-heading font-bold text-[#141413] px-1">Saved Reports ({reports.length})</div>
          {reports.length === 0 ? (
            <div className="p-4 text-xs text-[#57534E]">No reports yet. Click Compile New Report above.</div>
          ) : (
            reports.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  selected?.id === r.id ? 'bg-[#F3F0E8] border-[#141413]' : 'bg-white border-[#E6E2D8]'
                }`}
              >
                <div className="text-xs font-heading font-bold text-[#141413] truncate">{r.title}</div>
                <div className="text-[10px] font-mono text-[#57534E] mt-1">#{r.id.slice(0, 8)} &middot; {r.report_type}</div>
              </button>
            ))
          )}
        </div>

        {/* Detail White-Paper Dossier */}
        <div className="editorial-card p-6 sm:p-8 space-y-6 min-h-[460px]">
          {!selected || !payload ? (
            <div className="py-16 text-center text-xs text-[#57534E]">
              <FileBarChart className="w-7 h-7 mx-auto text-[#D9381E] mb-2" />
              Select or compile a report to inspect its executive summary and discrepancy matrix.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE9E0] pb-4">
                <h2 className="text-xl font-display font-semibold text-[#141413]">{payload.title || selected.title}</h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['pdf', 'docx', 'xlsx', 'csv', 'json'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={async () => {
                        const out = await api.reports.exportReport(selected.id, fmt);
                        const blob = out instanceof Blob ? out : new Blob([out], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `report_${selected.id.slice(0, 8)}.${fmt}`;
                        a.click();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F3F0E8] hover:bg-[#141413] hover:text-white text-[10px] font-mono font-bold uppercase"
                    >
                      <Download className="w-3 h-3" />
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-heading font-bold text-[#141413]">1. Executive Summary</h3>
                <p className="text-xs leading-relaxed text-[#57534E]">{payload.executiveSummary}</p>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-heading font-bold text-[#141413]">3. Structured Discrepancy Matrix</h3>
                <div className="overflow-x-auto border border-[#E6E2D8] rounded-xl">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="bg-[#F3F0E8] border-b border-[#E6E2D8] text-[10px] uppercase tracking-wider text-[#57534E]">
                      <tr>
                        <th className="py-2.5 px-4 font-bold">Document Title</th>
                        <th className="py-2.5 px-4 font-bold">Format</th>
                        <th className="py-2.5 px-4 font-bold">Reference ID</th>
                        <th className="py-2.5 px-4 font-bold text-right">Severity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE9E0]">
                      {(payload.documentsAnalyzed || []).map((doc, i) => (
                        <tr key={i} className="hover:bg-[#FBF9F5]">
                          <td className="py-2.5 px-4 font-semibold text-[#141413]">{doc.title}</td>
                          <td className="py-2.5 px-4 font-mono uppercase text-[#D9381E] font-semibold">{doc.fileType}</td>
                          <td className="py-2.5 px-4 font-mono text-[#57534E]">{doc.id.slice(0, 12)}</td>
                          <td className="py-2.5 px-4 text-right">
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-[#EEF6F1] text-[#1F6E43] border border-[#C3DFCE] text-[10px] font-semibold">
                              Verified
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] text-xs text-[#57534E] space-y-1">
                <div className="font-heading font-bold text-[#141413]">Notice of Advisory Intent</div>
                <p>Compiled strictly for human verification and evidence review; similarity metrics are not formal legal verdicts.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
