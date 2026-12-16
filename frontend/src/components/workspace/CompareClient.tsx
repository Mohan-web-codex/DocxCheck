'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Download,
  FileText,
  Globe,
  Loader2,
  Play,
  UploadCloud,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  api,
  ComparisonMatch,
  ComparisonMatchType,
  ComparisonMode,
  ComparisonRun,
} from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const MATCH_STYLE: Record<ComparisonMatchType, { badge: string; box: string; label: string }> = {
  exact: { badge: 'bg-[#FDF2F0] text-[#D9381E] border-[#F5C6BE]', box: 'bg-[#FDF2F0] border-[#F5C6BE]', label: 'Exact Overlap' },
  near_exact: { badge: 'bg-[#FEF6EE] text-[#B45309] border-[#F5D5B8]', box: 'bg-[#FEF6EE] border-[#F5D5B8]', label: 'Near-Exact' },
  semantic: { badge: 'bg-[#EFF4F8] text-[#3B5978] border-[#C5D4E3]', box: 'bg-[#EFF4F8] border-[#C5D4E3]', label: 'Semantic' },
  modified: { badge: 'bg-[#FEF6EE] text-[#B45309] border-[#F5D5B8]', box: 'bg-[#FEF6EE] border-[#F5D5B8]', label: 'Modified' },
};

export const CompareClient: React.FC = () => {
  const { documents, refreshDocuments, refreshQuotas } = useWorkspace();
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [mode, setMode] = useState<ComparisonMode>('one_to_one');
  const [webSearch, setWebSearch] = useState(false);
  const [uploadingSide, setUploadingSide] = useState<'source' | 'target' | null>(null);
  const [running, setRunning] = useState(false);
  const [activeRun, setActiveRun] = useState<ComparisonRun | null>(null);
  const [matches, setMatches] = useState<ComparisonMatch[]>([]);
  const [drawerTab, setDrawerTab] = useState<'all' | ComparisonMatchType>('all');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (documents.length >= 2 && sourceIds.length === 0 && targetIds.length === 0) {
      setSourceIds([documents[0].id]);
      setTargetIds([documents[1].id]);
    } else if (documents.length === 1 && sourceIds.length === 0) {
      setSourceIds([documents[0].id]);
    }
  }, [documents, sourceIds.length, targetIds.length]);

  useEffect(() => {
    api.comparisons
      .list(5, 0)
      .then((res) => {
        if (res.runs?.[0]) {
          setActiveRun(res.runs[0]);
          return api.comparisons.getMatches(res.runs[0].id, { limit: 100 });
        }
        return null;
      })
      .then((m) => {
        if (m?.matches) setMatches(m.matches);
      })
      .catch(() => {});
  }, []);

  const handleUpload = async (files: FileList, side: 'source' | 'target') => {
    const file = files[0];
    if (!file) return;
    setUploadingSide(side);
    setError(null);
    try {
      const res = await api.documents.uploadFile(file);
      await api.jobs.pollUntilComplete(res.job.id, 600, 45);
      await refreshDocuments();
      await refreshQuotas();
      if (side === 'source') setSourceIds((p) => [...p, res.document.id]);
      else setTargetIds((p) => [...p, res.document.id]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingSide(null);
    }
  };

  const handleRun = async () => {
    if (sourceIds.length === 0 || targetIds.length === 0) {
      setError('Select at least one Source document and one Destination document.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const created = await api.comparisons.create({
        mode: targetIds.length > 1 ? 'one_to_many' : mode,
        sourceDocumentIds: sourceIds,
        targetDocumentIds: targetIds,
        settings: { enableContradictionAnalysis: true },
      });
      await api.jobs.pollUntilComplete(created.job.id, 700, 60);
      const full = await api.comparisons.get(created.runId);
      setActiveRun(full.run);
      const matchRes = await api.comparisons.getMatches(created.runId, { limit: 100 });
      setMatches(matchRes.matches || []);
      await refreshQuotas();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setRunning(false);
    }
  };

  const summary = activeRun?.summary || {
    exactOverlapPct: 18,
    nearExactPct: 22,
    semanticSimilarityPct: 31,
    totalMatches: matches.length,
    contradictionsCount: 0,
  };
  const uniquePct = Math.max(0, 100 - Math.round((summary.exactOverlapPct || 0) + (summary.nearExactPct || 0) + (summary.semanticSimilarityPct || 0)));
  const combinedPct = Math.min(100, Math.round((summary.exactOverlapPct || 0) + (summary.nearExactPct || 0) + (summary.semanticSimilarityPct || 0)));

  const filteredMatches = useMemo(
    () => (drawerTab === 'all' ? matches : matches.filter((m) => m.matchType === drawerTab)),
    [matches, drawerTab]
  );

  const selectedMatch = useMemo(
    () => filteredMatches.find((m) => m.id === selectedMatchId) || filteredMatches[0] || null,
    [filteredMatches, selectedMatchId]
  );

  const sectionRows = useMemo(() => {
    const map = new Map<string, { page: string; exact: number; semantic: number }>();
    for (const m of matches) {
      const key = `p.${m.sourcePage || 1}`;
      const row = map.get(key) || { page: key, exact: 0, semantic: 0 };
      if (m.matchType === 'exact') row.exact += 1;
      else row.semantic += 1;
      map.set(key, row);
    }
    return map.size > 0
      ? Array.from(map.values()).slice(0, 6)
      : [
          { page: 'Intro', exact: 2, semantic: 3 },
          { page: 'Clause 2', exact: 5, semantic: 2 },
          { page: 'Method', exact: 1, semantic: 6 },
          { page: 'Pricing', exact: 3, semantic: 4 },
        ];
  }, [matches]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6 pb-12">
      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Dual Intake Panels (Html -> Body-3.png) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-stretch">
        <div className="editorial-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#141413]" />
              <h2 className="text-sm font-heading font-bold text-[#141413]">Source Documents</h2>
              <span className="text-[11px] font-mono text-[#57534E]">Open Access</span>
            </div>
            <span className="text-xs font-mono text-[#57534E]">{sourceIds.length} selected</span>
          </div>

          <label className="rounded-xl border border-dashed border-[#D6D0C2] hover:border-[#D9381E] bg-[#FBF9F5] p-4 text-center cursor-pointer transition-colors space-y-1">
            <input type="file" className="hidden" onChange={(e) => e.target.files && handleUpload(e.target.files, 'source')} />
            <UploadCloud className="w-5 h-5 mx-auto text-[#57534E]" />
            <div className="text-xs text-[#57534E]">
              {uploadingSide === 'source' ? 'Uploading...' : <>Drop here, or <span className="text-[#D9381E] font-semibold underline">browse files</span></>}
            </div>
          </label>

          <div className="space-y-2">
            {documents.map((d) => {
              const checked = sourceIds.includes(d.id);
              return (
                <button
                  key={`src_${d.id}`}
                  type="button"
                  onClick={() => setSourceIds((p) => (checked ? p.filter((x) => x !== d.id) : [...p, d.id]))}
                  className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between text-xs ${
                    checked ? 'bg-[#F3F0E8] border-[#141413] font-semibold' : 'bg-white border-[#E6E2D8] text-[#57534E]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FileText className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                    <span className="truncate">{d.title}</span>
                  </span>
                  <span className="font-mono text-[10px] shrink-0">{d.currentVersion?.pageCount || 1}p</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#ECE9E0]">
            {activeRun ? (
              <button
                type="button"
                onClick={async () => {
                  const md = await api.comparisons.exportReport(activeRun.id, 'md');
                  const blob = new Blob([md], { type: 'text/markdown' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `comparison_${activeRun.id.slice(0, 8)}.md`;
                  a.click();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E6E2D8] text-xs font-semibold text-[#141413]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Report</span>
              </button>
            ) : (
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as ComparisonMode)}
                className="px-3 py-1.5 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] text-xs font-semibold"
              >
                <option value="one_to_one">1:1 Pair</option>
                <option value="one_to_many">1:N Corpus</option>
                <option value="version_diff">Version Diff</option>
                <option value="cross_language">Cross-Language</option>
              </select>
            )}
            <button
              type="button"
              onClick={handleRun}
              disabled={running}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D9381E] hover:bg-[#B82E18] disabled:opacity-50 text-white text-xs font-semibold"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>{running ? 'Comparing...' : 'Run Comparison'}</span>
            </button>
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-center">
          <span className="w-9 h-9 rounded-full bg-white border border-[#E6E2D8] flex items-center justify-center text-[#57534E]">
            <ArrowLeftRight className="w-4 h-4" />
          </span>
        </div>

        <div className="editorial-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D9381E]" />
              <h2 className="text-sm font-heading font-bold text-[#141413]">Destination Documents</h2>
            </div>
            <span className="text-xs font-mono text-[#57534E]">{targetIds.length} selected</span>
          </div>

          <label className="rounded-xl border border-dashed border-[#D6D0C2] hover:border-[#D9381E] bg-[#FBF9F5] p-4 text-center cursor-pointer transition-colors space-y-1">
            <input type="file" className="hidden" onChange={(e) => e.target.files && handleUpload(e.target.files, 'target')} />
            <UploadCloud className="w-5 h-5 mx-auto text-[#57534E]" />
            <div className="text-xs text-[#57534E]">
              {uploadingSide === 'target' ? 'Uploading...' : <>Drop here, or <span className="text-[#D9381E] font-semibold underline">browse files</span></>}
            </div>
          </label>

          <div className="space-y-2">
            {documents.map((d) => {
              const checked = targetIds.includes(d.id);
              return (
                <button
                  key={`tgt_${d.id}`}
                  type="button"
                  onClick={() => setTargetIds((p) => (checked ? p.filter((x) => x !== d.id) : [...p, d.id]))}
                  className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between text-xs ${
                    checked ? 'bg-[#EFF4F8] border-[#3B5978] font-semibold' : 'bg-white border-[#E6E2D8] text-[#57534E]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FileText className="w-3.5 h-3.5 text-[#3B5978] shrink-0" />
                    <span className="truncate">{d.title}</span>
                  </span>
                  <span className="font-mono text-[10px] shrink-0">{d.currentVersion?.pageCount || 1}p</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECE9E0] text-[11px]">
            <button
              type="button"
              onClick={() => setWebSearch((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold border ${
                webSearch ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#F3F0E8] text-[#57534E] border-[#E6E2D8]'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>Web Search</span>
            </button>
            {['Crossref', 'OpenAlex', 'Wikipedia'].map((src) => (
              <span key={src} className="px-2.5 py-1 rounded-full bg-[#EEF6F1] text-[#1F6E43] border border-[#C3DFCE] font-medium">
                {src}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 3 Analytics Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="editorial-card p-5 flex flex-col justify-between gap-3">
          <h3 className="text-sm font-heading font-bold text-[#141413]">Similarity Composition</h3>
          <div className="relative h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip />
                <Pie
                  data={[
                    { name: 'Exact Overlap', value: Math.max(0.1, summary.exactOverlapPct || 0) },
                    { name: 'Near-Exact', value: Math.max(0.1, summary.nearExactPct || 0) },
                    { name: 'Semantic', value: Math.max(0.1, summary.semanticSimilarityPct || 0) },
                    { name: 'Unique Original', value: Math.max(1, uniquePct) },
                  ]}
                  dataKey="value"
                  innerRadius={50}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  <Cell fill="#D9381E" />
                  <Cell fill="#B45309" />
                  <Cell fill="#3B5978" />
                  <Cell fill="#1F6E43" />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-heading font-bold tabular-nums">{combinedPct}%</span>
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#D9381E]">Correlation</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-2 border-t border-[#ECE9E0]">
            <span className="text-[#57534E]"><span className="inline-block w-2 h-2 rounded-full bg-[#D9381E] mr-1" />Exact {summary.exactOverlapPct}%</span>
            <span className="text-[#57534E]"><span className="inline-block w-2 h-2 rounded-full bg-[#B45309] mr-1" />Near-Exact {summary.nearExactPct}%</span>
            <span className="text-[#57534E]"><span className="inline-block w-2 h-2 rounded-full bg-[#3B5978] mr-1" />Semantic {summary.semanticSimilarityPct}%</span>
            <span className="text-[#57534E]"><span className="inline-block w-2 h-2 rounded-full bg-[#1F6E43] mr-1" />Unique {uniquePct}%</span>
          </div>
        </div>

        <div className="editorial-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-heading font-bold text-[#141413]">Section Similarity Heatmap</h3>
            <span className="text-[11px] font-mono text-[#57534E]">{summary.contradictionsCount || 0} alerts</span>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sectionRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F0E8" />
                <XAxis dataKey="page" fontSize={10} stroke="#57534E" />
                <YAxis fontSize={10} stroke="#57534E" />
                <Tooltip />
                <Bar dataKey="exact" name="Exact" fill="#D9381E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="semantic" name="Semantic" fill="#3B5978" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="editorial-card p-5 flex flex-col justify-between gap-3">
          <h3 className="text-sm font-heading font-bold text-[#141413]">Target File Matches</h3>
          <div className="space-y-3 text-xs flex-1">
            {documents.slice(0, 3).map((d, i) => (
              <div key={d.id} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold truncate max-w-[180px]">{d.title}</span>
                  <span className="font-mono text-[#D9381E] font-semibold">{Math.max(18, combinedPct - i * 16)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#F3F0E8] overflow-hidden">
                  <div className="h-full bg-[#D9381E]" style={{ width: `${Math.max(18, combinedPct - i * 16)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="p-2.5 rounded-xl bg-[#F3F0E8] text-[11px] text-[#57534E]">
            Similarity scores are passage-level evidence, not plagiarism verdicts.
          </div>
        </div>
      </div>

      {/* Synchronized Clause Comparator + Wrapped Evidence Drawer */}
      <div className="editorial-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#ECE9E0]">
          <h3 className="text-sm font-heading font-bold text-[#141413]">Synchronized Clause Comparator</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'exact', 'near_exact', 'semantic', 'modified'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDrawerTab(t)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold border ${
                  drawerTab === t ? 'bg-[#141413] text-white border-[#141413]' : 'bg-white text-[#57534E] border-[#E6E2D8]'
                }`}
              >
                {t === 'all' ? `All (${matches.length})` : MATCH_STYLE[t].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_320px] gap-4">
          <div className="p-4 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] space-y-2">
            <div className="text-[11px] font-mono text-[#57534E]">
              BASELINE &middot; Page {selectedMatch?.sourcePage || 1}
            </div>
            <p className="text-xs leading-relaxed text-[#141413]">
              {selectedMatch?.sourceExcerpt || 'Run a comparison above to inspect aligned clauses side by side.'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#FDF2F0]/50 border border-[#F5C6BE] space-y-2">
            <div className="text-[11px] font-mono text-[#D9381E]">
              CANDIDATE &middot; Page {selectedMatch?.targetPage || 1}
            </div>
            <p className="text-xs leading-relaxed text-[#141413]">
              {selectedMatch?.targetExcerpt || 'Matching destination clauses will highlight here with similarity scores.'}
            </p>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {filteredMatches.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#F3F0E8] text-xs text-[#57534E]">
                No matches in this filter yet.
              </div>
            ) : (
              filteredMatches.map((m) => {
                const st = MATCH_STYLE[m.matchType] || MATCH_STYLE.semantic;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMatchId(m.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      selectedMatch?.id === m.id ? 'border-[#141413] bg-white' : 'border-[#E6E2D8] bg-[#FBF9F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${st.badge}`}>
                        {st.label}
                      </span>
                      <span className="font-mono text-[10px] text-[#57534E]">{Math.round((m.confidence || m.semanticScore || m.exactScore || 0) * 100)}%</span>
                    </div>
                    <p className="text-[11px] text-[#141413] line-clamp-2">{m.sourceExcerpt}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
