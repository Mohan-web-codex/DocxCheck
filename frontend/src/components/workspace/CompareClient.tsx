'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowUpDown,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitCompareArrows,
  Globe,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  UploadCloud,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  api,
  ApiError,
  ComparisonMatch,
  ComparisonMatchType,
  ComparisonMode,
  ComparisonRun,
  DocumentRecord,
  SourceTraceResult,
} from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const MODE_OPTIONS: Array<{
  id: ComparisonMode;
  label: string;
  shortDesc: string;
  multiDoc: boolean;
}> = [
  { id: 'one_to_one', label: '1:1', shortDesc: 'Single pair', multiDoc: false },
  { id: 'one_to_many', label: '1:N', shortDesc: '1 source vs N targets', multiDoc: true },
  { id: 'many_to_many', label: 'M:N', shortDesc: 'Corpus matrix', multiDoc: true },
  { id: 'version_diff', label: 'Version Diff', shortDesc: 'Revision & structural diff', multiDoc: false },
  { id: 'cross_language', label: 'Cross-Language', shortDesc: 'Multilingual semantic', multiDoc: false },
];

const MATCH_STYLE: Record<ComparisonMatchType, { badge: string; box: string; label: string }> = {
  exact: {
    badge: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
    box: 'bg-[#EFF6FF] border-[#BFDBFE]',
    label: 'Exact Overlap',
  },
  near_exact: {
    badge: 'bg-[#FDF6E9] text-[#A15C07] border-[#F0D29C]',
    box: 'bg-[#FDF6E9] border-[#F0D29C]',
    label: 'Near-Exact',
  },
  semantic: {
    badge: 'bg-[#F0FDFA] text-[#0D9488] border-[#99F6E4]',
    box: 'bg-[#F0FDFA] border-[#99F6E4]',
    label: 'Semantic',
  },
  modified: {
    badge: 'bg-amber-500/10 text-[#D97706] border-amber-500/30',
    box: 'bg-amber-50 border-amber-300',
    label: 'Modified',
  },
};

export const CompareClient: React.FC = () => {
  const {
    authStatus,
    user,
    quotas,
    documents,
    documentsLoading,
    refreshDocuments,
    refreshQuotas,
    linkAccount,
  } = useWorkspace();

  const [mode, setMode] = useState<ComparisonMode>('one_to_one');
  const [sourceDocIds, setSourceDocIds] = useState<string[]>([]);
  const [targetDocIds, setTargetDocIds] = useState<string[]>([]);

  const [recentRuns, setRecentRuns] = useState<ComparisonRun[]>([]);
  const [activeRun, setActiveRun] = useState<ComparisonRun | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStage, setJobStage] = useState<string>('');
  const [matches, setMatches] = useState<ComparisonMatch[]>([]);
  const [matchFilter, setMatchFilter] = useState<ComparisonMatchType | 'all'>('all');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [mobileClausePane, setMobileClausePane] = useState<'source' | 'target' | 'both'>('source');

  const [sourceDocDetail, setSourceDocDetail] = useState<DocumentRecord | null>(null);
  const [targetDocDetail, setTargetDocDetail] = useState<DocumentRecord | null>(null);

  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    upgradePrompt?: boolean;
    code?: string;
  } | null>(null);

  const [upgradeEmail, setUpgradeEmail] = useState<string>('');
  const [upgradeLoading, setUpgradeLoading] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<'md' | 'json' | null>(null);
  const [includeWebOriginSearch, setIncludeWebOriginSearch] = useState<boolean>(false);
  const [webOriginTrace, setWebOriginTrace] = useState<SourceTraceResult | null>(null);
  const [uploadingSide, setUploadingSide] = useState<'source' | 'target' | null>(null);
  const [dragOverSide, setDragOverSide] = useState<'source' | 'target' | null>(null);
  const [showLibraryPickerSide, setShowLibraryPickerSide] = useState<'source' | 'target' | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const pollAbortRef = useRef<boolean>(false);
  const sourceHighlightRef = useRef<HTMLDivElement | null>(null);
  const targetHighlightRef = useRef<HTMLDivElement | null>(null);

  const isGuest = user?.isAnonymous ?? quotas?.isAnonymous ?? true;
  const maxDocsAllowed = quotas?.policy?.maxDocsPerComparison ?? (isGuest ? 2 : 100);
  const totalSelectedDocs = useMemo(
    () => new Set([...sourceDocIds, ...targetDocIds]).size,
    [sourceDocIds, targetDocIds]
  );
  const guestBlockedSelection =
    isGuest &&
    (mode === 'one_to_many' || mode === 'many_to_many' || totalSelectedDocs > 2);

  // Preselect first 2 documents if none selected yet
  useEffect(() => {
    if (documents.length >= 2 && sourceDocIds.length === 0 && targetDocIds.length === 0) {
      setSourceDocIds([documents[0].id]);
      setTargetDocIds([documents[1].id]);
    } else if (documents.length === 1 && sourceDocIds.length === 0) {
      setSourceDocIds([documents[0].id]);
    }
  }, [documents, sourceDocIds.length, targetDocIds.length]);

  const loadRecentRuns = useCallback(async () => {
    if (authStatus !== 'ready') return;
    try {
      const { runs } = await api.comparisons.list(10, 0);
      setRecentRuns(runs);
    } catch {
      // Non-fatal on initial load
    }
  }, [authStatus]);

  useEffect(() => {
    loadRecentRuns();
  }, [loadRecentRuns]);

  const loadCompletedRunDetails = useCallback(async (runId: string) => {
    const [{ run }, { matches: loadedMatches }] = await Promise.all([
      api.comparisons.get(runId),
      api.comparisons.getMatches(runId, { limit: 200 }),
    ]);
    setActiveRun(run);
    setMatches(loadedMatches);
    if (loadedMatches.length > 0) {
      setSelectedMatchId(loadedMatches[0].id);
    } else {
      setSelectedMatchId(null);
    }
    return run;
  }, []);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      pollAbortRef.current = true;
    };
  }, []);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) || matches[0] || null,
    [matches, selectedMatchId]
  );

  // Load full extracted pages for the side-by-side panes when selection or active match changes
  useEffect(() => {
    const activeSrcDocId = selectedMatch?.sourceDocumentId || sourceDocIds[0];
    const activeTgtDocId = selectedMatch?.targetDocumentId || targetDocIds[0];

    let cancelled = false;

    async function fetchDetails() {
      if (activeSrcDocId) {
        const localSrc = documents.find((d) => d.id === activeSrcDocId);
        if (localSrc?.currentVersion?.extractedPages?.length) {
          setSourceDocDetail(localSrc);
        } else {
          try {
            const fullSrc = await api.documents.get(activeSrcDocId);
            if (!cancelled) setSourceDocDetail(fullSrc);
          } catch {
            if (!cancelled && localSrc) setSourceDocDetail(localSrc);
          }
        }
      } else {
        setSourceDocDetail(null);
      }

      if (activeTgtDocId) {
        const localTgt = documents.find((d) => d.id === activeTgtDocId);
        if (localTgt?.currentVersion?.extractedPages?.length) {
          setTargetDocDetail(localTgt);
        } else {
          try {
            const fullTgt = await api.documents.get(activeTgtDocId);
            if (!cancelled) setTargetDocDetail(fullTgt);
          } catch {
            if (!cancelled && localTgt) setTargetDocDetail(localTgt);
          }
        }
      } else {
        setTargetDocDetail(null);
      }
    }

    fetchDetails();
    return () => {
      cancelled = true;
    };
  }, [selectedMatch, sourceDocIds, targetDocIds, documents]);

  // Synchronized scroll-into-view when user selects a match card
  useEffect(() => {
    if (!selectedMatch) return;
    sourceHighlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    targetHighlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [selectedMatch]);

  const toggleSourceDoc = (id: string) => {
    if (mode === 'one_to_one' || mode === 'one_to_many' || mode === 'version_diff' || mode === 'cross_language') {
      setSourceDocIds([id]);
    } else {
      setSourceDocIds((prev) => (prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]));
    }
  };

  const toggleTargetDoc = (id: string) => {
    if (mode === 'one_to_one' || mode === 'version_diff' || mode === 'cross_language') {
      setTargetDocIds([id]);
    } else {
      setTargetDocIds((prev) => (prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]));
    }
  };

  const handleSwapSides = () => {
    setSourceDocIds(targetDocIds);
    setTargetDocIds(sourceDocIds);
  };

  const handleSideDropUpload = async (side: 'source' | 'target', fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorBanner(null);
    setUploadingSide(side);
    try {
      const files = Array.from(fileList);
      const addedDocIds: string[] = [];
      for (const file of files) {
        const res = await api.documents.uploadFile(file);
        if (res.job?.id) {
          await api.jobs.pollUntilComplete(res.job.id, 700, 40).catch(() => {});
        }
        if (res.document?.id) {
          addedDocIds.push(res.document.id);
        }
      }
      await Promise.all([refreshDocuments(), refreshQuotas()]);
      if (addedDocIds.length > 0) {
        if (side === 'source') {
          setSourceDocIds((prev) =>
            mode === 'many_to_many' ? Array.from(new Set([...prev, ...addedDocIds])) : [addedDocIds[0]]
          );
        } else {
          setTargetDocIds((prev) =>
            mode === 'one_to_many' || mode === 'many_to_many'
              ? Array.from(new Set([...prev, ...addedDocIds]))
              : [addedDocIds[0]]
          );
        }
      }
    } catch (err: any) {
      setErrorBanner({
        message: err instanceof Error ? err.message : 'Upload failed during drag-and-drop.',
        upgradePrompt: err instanceof ApiError && Boolean(err.quotaInfo?.upgradePrompt),
      });
    } finally {
      setUploadingSide(null);
      setDragOverSide(null);
    }
  };

  const pollComparisonJob = async (runId: string, jobId: string) => {
    pollAbortRef.current = false;
    setIsPolling(true);
    let triggeredWorker = false;

    try {
      for (let attempt = 0; attempt < 60; attempt++) {
        if (pollAbortRef.current) return;

        const job = await api.jobs.get(jobId);
        setJobStage(job.stage || job.status);

        if (job.status === 'succeeded' || job.status === 'completed') {
          await loadCompletedRunDetails(runId);
          if (includeWebOriginSearch && sourceDocIds[0]) {
            try {
              const trace = await api.askDoc.runSourceTrace(sourceDocIds[0], true);
              setWebOriginTrace(trace);
            } catch {
              // Non-fatal if source trace limit reached or offline
            }
          } else {
            setWebOriginTrace(null);
          }
          await Promise.all([loadRecentRuns(), refreshQuotas()]);
          return;
        }

        if (job.status === 'failed' || job.status === 'cancelled') {
          const { run } = await api.comparisons.get(runId);
          setActiveRun(run);
          setErrorBanner({
            message:
              job.status === 'cancelled'
                ? 'Comparison job was cancelled.'
                : job.errorMessage || 'Comparison failed during worker execution.',
            code: job.errorCode,
          });
          await loadRecentRuns();
          return;
        }

        if (attempt === 1 && !triggeredWorker && job.status === 'queued') {
          triggeredWorker = true;
          fetch('/api/v1/dev/trigger-worker', { method: 'POST' }).catch(() => {});
        }

        await new Promise((r) => setTimeout(r, 900));
      }
      setErrorBanner({ message: 'Comparison job timed out while polling worker progress.', code: 'TIMEOUT' });
    } catch (err) {
      setErrorBanner({
        message: err instanceof Error ? err.message : 'Failed while polling comparison job.',
      });
    } finally {
      setIsPolling(false);
    }
  };

  const handleRunComparison = async () => {
    setErrorBanner(null);

    if (sourceDocIds.length === 0 || targetDocIds.length === 0) {
      setErrorBanner({ message: 'Select at least one source and one target document.' });
      return;
    }

    setIsStarting(true);
    try {
      const created = await api.comparisons.create({
        mode,
        sourceDocumentIds: sourceDocIds,
        targetDocumentIds: targetDocIds,
      });

      setActiveJobId(created.jobId);
      setJobStage('queued');
      setMatches([]);
      setSelectedMatchId(null);

      const { run } = await api.comparisons.get(created.runId);
      setActiveRun(run);
      await refreshQuotas();
      await pollComparisonJob(created.runId, created.jobId);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorBanner({
          message: err.message,
          upgradePrompt: Boolean(err.quotaInfo?.upgradePrompt),
          code: err.errorCode,
        });
      } else {
        setErrorBanner({
          message: err instanceof Error ? err.message : 'Failed to start comparison.',
        });
      }
    } finally {
      setIsStarting(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJobId) return;
    pollAbortRef.current = true;
    try {
      await api.jobs.cancel(activeJobId);
      setIsPolling(false);
      setJobStage('cancelled');
      if (activeRun) {
        const { run } = await api.comparisons.get(activeRun.id);
        setActiveRun(run);
      }
      await loadRecentRuns();
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Unable to cancel job.' });
    }
  };

  const handleUpgradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upgradeEmail.trim()) return;
    setUpgradeLoading(true);
    const ok = await linkAccount(upgradeEmail.trim());
    setUpgradeLoading(false);
    if (ok) {
      setUpgradeEmail('');
      setErrorBanner(null);
      await refreshQuotas();
    }
  };

  const handleExport = async (format: 'md' | 'json') => {
    if (!activeRun) return;
    setExportingFormat(format);
    try {
      const text = await api.comparisons.exportReport(activeRun.id, format);
      const blob = new Blob([text], {
        type: format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `docxcheck-comparison-${activeRun.id.slice(0, 8)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExportingFormat(null);
    }
  };

  const filteredMatches = useMemo(() => {
    if (matchFilter === 'all') return matches;
    return matches.filter((m) => m.matchType === matchFilter);
  }, [matches, matchFilter]);

  const summary = activeRun?.summary || null;
  const structural = activeRun?.structuralDiff || null;
  const contradictions = activeRun?.contradictions || [];

  const renderDocumentPages = (
    doc: DocumentRecord | null,
    activeExcerpt: string | undefined,
    activePage: number | undefined,
    matchType: ComparisonMatchType | undefined,
    highlightRef: React.MutableRefObject<HTMLDivElement | null>,
    sideLabel: string
  ) => {
    if (!doc) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#FAF9F5]/60">
          <div className="max-w-xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-[#EFECE4] border border-[#E2DFD6] text-[#525049] flex items-center justify-center mx-auto font-mono text-xs font-bold">
              {sideLabel === 'Source' ? '01' : '02'}
            </div>
            <div className="text-xs font-semibold text-[#171614]">
              {sideLabel} pane waiting
            </div>
            <p className="text-[11px] text-[#525049] leading-relaxed">
              Drop a file or pick from My Documents above to load {sideLabel.toLowerCase()} pages for synchronized inspection.
            </p>
          </div>
        </div>
      );
    }

    const pages = doc.currentVersion?.extractedPages || [];
    if (pages.length === 0) {
      return (
        <div className="flex-1 flex items-center justify-center p-6 text-xs text-text-muted">
          No extracted pages available yet for {doc.title}. Ensure ingestion has completed.
        </div>
      );
    }

    const style = matchType ? MATCH_STYLE[matchType] : MATCH_STYLE.semantic;
    const excerptSnippet = activeExcerpt ? activeExcerpt.slice(0, 80).trim() : '';

    return (
      <div className="p-4 flex-1 overflow-y-auto text-xs leading-relaxed space-y-4 font-serif text-text-main bg-surface">
        {pages.map((p) => {
          const isMatchPage = activeExcerpt && (activePage === p.pageNumber || (excerptSnippet && p.rawText.includes(excerptSnippet)));
          let idx = -1;
          if (activeExcerpt) {
            idx = p.rawText.indexOf(activeExcerpt.slice(0, 120));
            if (idx === -1 && excerptSnippet) idx = p.rawText.indexOf(excerptSnippet);
          }

          return (
            <div key={p.id || p.pageNumber} className="space-y-1.5">
              <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-text-muted border-b border-border-subtle pb-1">
                Page {p.pageNumber}
              </div>
              {idx >= 0 && activeExcerpt ? (
                <div className="whitespace-pre-wrap">
                  <span>{p.rawText.slice(0, idx)}</span>
                  <div
                    ref={isMatchPage ? highlightRef : undefined}
                    className={`my-2 p-2.5 rounded-xl border ${style.box} text-text-main pulse-highlight`}
                  >
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider block mb-1">
                      [{style.label} • Page {p.pageNumber}]
                    </span>
                    <span>{p.rawText.slice(idx, idx + Math.min(activeExcerpt.length, p.rawText.length - idx))}</span>
                  </div>
                  <span>{p.rawText.slice(idx + Math.min(activeExcerpt.length, p.rawText.length - idx))}</span>
                </div>
              ) : (
                <div className="whitespace-pre-wrap">
                  {p.rawText}
                  {isMatchPage && activeExcerpt && (
                    <div
                      ref={highlightRef}
                      className={`mt-2 p-2.5 rounded-xl border ${style.box} text-text-main`}
                    >
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider block mb-1">
                        [{style.label} • Page {p.pageNumber}]
                      </span>
                      {activeExcerpt}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  if (authStatus === 'loading' || (documentsLoading && documents.length === 0)) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 bg-canvas">
        <div className="flex flex-col items-center gap-3 text-text-muted text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span>Loading workspace documents &amp; comparison engine...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-canvas">
      {/* Top Header */}
      <div className="bg-white border-b border-[#E2DFD6] px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <GitCompareArrows className="w-5 h-5 text-[#C93B26]" />
            <h1 className="text-xl font-display font-semibold text-[#171614] tracking-tight">
              Hybrid Document Comparison &amp; Diff
            </h1>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F4F2EC] text-[#171614] font-mono font-medium border border-[#E2DFD6] tabular-nums">
              {isGuest
                ? `Guest limit: max ${maxDocsAllowed} docs · ${quotas?.remaining?.comparisons ?? 2}/${quotas?.policy?.maxComparisonsPerDay ?? 2} runs left`
                : `Registered: up to ${maxDocsAllowed} docs · ${quotas?.remaining?.comparisons ?? 25}/${quotas?.policy?.maxComparisonsPerDay ?? 25} runs left`}
            </span>
          </div>
          <p className="text-xs text-[#525049] mt-0.5">
            N-gram shingling, pgvector semantic alignment, structural section diff, and human-review discrepancy flags.
          </p>
        </div>

        {/* Mode Selector */}
        <div className="flex flex-wrap items-center gap-1.5 bg-surface-subtle p-1 rounded-xl border border-border-subtle">
          {MODE_OPTIONS.map((opt) => {
            const lockedForGuest = isGuest && opt.multiDoc;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                title={opt.shortDesc}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                  mode === opt.id
                    ? 'bg-ink text-ivory'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                <span>{opt.label}</span>
                {lockedForGuest && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-primary-soft text-primary">
                    Account
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Workspace Container */}
      <div className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Guest Tier Inline Upgrade Banner OR Error Banner */}
        {(guestBlockedSelection || errorBanner) && (
          <div className="bg-white border border-[#FF5A45]/35 rounded-[22px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs">
            <div className="flex items-start gap-2.5 text-xs">
              <ShieldAlert className="w-4 h-4 text-[#FF5A45] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[#1B1B1B]">
                  {errorBanner?.message ||
                    'Guest sessions are limited to 1:1, Version Diff, or single-pair Cross-Language comparisons (max 2 documents).'}
                </div>
                {(guestBlockedSelection || errorBanner?.upgradePrompt) && (
                  <div className="text-[#5C5B56]">
                    Link your email to unlock multi-document 1:N and M:N comparisons (up to 100 documents &amp; 25 runs/day) without losing existing files.
                  </div>
                )}
              </div>
            </div>

            {(guestBlockedSelection || errorBanner?.upgradePrompt) && isGuest && (
              <form onSubmit={handleUpgradeSubmit} className="flex items-center gap-2 shrink-0">
                <input
                  type="email"
                  required
                  value={upgradeEmail}
                  onChange={(e) => setUpgradeEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="px-3 py-1.5 text-xs rounded-xl border border-[#E6E4DF] bg-[#FAF9F5] text-[#1B1B1B] w-44 sm:w-48"
                />
                <button
                  type="submit"
                  disabled={upgradeLoading}
                  className="px-3.5 py-1.5 rounded-xl bg-[#FF5A45] text-white text-xs font-semibold hover:bg-[#E54D35] disabled:opacity-60"
                >
                  {upgradeLoading ? 'Linking...' : 'Upgrade Free'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Source & Destination Dual-Intake Row matching Html -> Body-3.png */}
        <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-stretch">
          {/* Left: Source Documents Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverSide('source');
            }}
            onDragLeave={() => setDragOverSide(null)}
            onDrop={(e) => {
              e.preventDefault();
              handleSideDropUpload('source', e.dataTransfer.files);
            }}
            className={`lg:col-span-5 rounded-[22px] bg-white border p-5 flex flex-col justify-between gap-4 shadow-2xs transition-colors ${
              dragOverSide === 'source' ? 'border-[#FF5A45] ring-2 ring-[#FF5A45]/20' : 'border-[#E6E4DF]'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1B1B1B]" />
                  <h2 className="text-sm font-heading font-bold text-[#1B1B1B]">Source Documents</h2>
                  <span className="text-[11px] text-[#7A7870]">Max 10MB Guest</span>
                </div>
                <span className="text-xs font-mono font-semibold text-[#5C5B56] tabular-nums">
                  {sourceDocIds.length} {sourceDocIds.length === 1 ? 'file' : 'files'}
                </span>
              </div>

              {/* Dashed Upload Box */}
              <div className="rounded-2xl border border-dashed border-[#D6D3CB] bg-[#FAF9F5]/80 p-4 text-center space-y-2.5">
                <UploadCloud className="w-5 h-5 text-[#7A7870] mx-auto" />
                <div className="text-xs text-[#5C5B56]">
                  Drop here, or{' '}
                  <label className="font-semibold text-[#C63623] hover:text-[#FF5A45] underline cursor-pointer">
                    browse files
                    <input
                      type="file"
                      multiple={mode === 'many_to_many'}
                      className="hidden"
                      onChange={(e) => handleSideDropUpload('source', e.target.files)}
                    />
                  </label>
                  {uploadingSide === 'source' && <span className="ml-2 font-mono text-[#FF5A45]">Uploading...</span>}
                </div>
                <button
                  type="button"
                  onClick={() => setShowLibraryPickerSide((prev) => (prev === 'source' ? null : 'source'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-[#E6E4DF] hover:border-[#1B1B1B] text-[11px] font-semibold text-[#1B1B1B] shadow-2xs transition-colors"
                >
                  <span>+ Add from My Documents</span>
                </button>
              </div>

              {/* Inline Library Picker Drawer */}
              {showLibraryPickerSide === 'source' && (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] max-h-36 overflow-y-auto space-y-1">
                  {documents.length === 0 ? (
                    <div className="text-[11px] text-[#5C5B56] text-center py-2">No uploaded documents yet.</div>
                  ) : (
                    documents.map((doc) => {
                      const active = sourceDocIds.includes(doc.id);
                      return (
                        <button
                          key={`pick_src_${doc.id}`}
                          type="button"
                          onClick={() => toggleSourceDoc(doc.id)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 ${
                            active ? 'bg-[#1B1B1B] text-white font-semibold' : 'hover:bg-white text-[#1B1B1B]'
                          }`}
                        >
                          <span className="truncate">{doc.title}</span>
                          <span className="text-[10px] font-mono shrink-0">{doc.currentVersion?.pageCount || 1}p</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {/* Selected Source Chips matching Html -> Body-3.png */}
              <div className="space-y-2 max-h-40 overflow-y-auto pr-0.5">
                {sourceDocIds.length === 0 ? (
                  <div className="text-[11px] text-[#7A7870] px-1">No source document selected yet.</div>
                ) : (
                  sourceDocIds.map((docId) => {
                    const doc = documents.find((d) => d.id === docId);
                    if (!doc) return null;
                    return (
                      <div
                        key={`chip_src_${doc.id}`}
                        className="px-3 py-2.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center shrink-0">
                            <FileText className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#1B1B1B] truncate max-w-[165px]">
                                {doc.title}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#ECEAE2] text-[10px] font-mono font-semibold text-[#5C5B56] shrink-0">
                                {doc.currentVersion?.pageCount || 1}p
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-[#7A7870] truncate">
                              sha256: {doc.currentVersion?.sha256?.slice(0, 12) || doc.id.slice(0, 12)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Link
                            href={`/workspace?doc=${doc.id}`}
                            title="Inspect in Ask Doc"
                            className="p-1 text-[#5C5B56] hover:text-[#1B1B1B]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => setSourceDocIds((prev) => prev.filter((id) => id !== doc.id))}
                            aria-label={`Remove ${doc.title}`}
                            className="p-1 text-[#5C5B56] hover:text-[#C63623]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bottom Source Action Footer: Export & Coral CTA */}
            <div className="pt-3 border-t border-[#ECEAE2] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {recentRuns.length > 0 && (
                  <select
                    aria-label="Load previous comparison run"
                    value={activeRun?.id || ''}
                    onChange={(e) => e.target.value && loadCompletedRunDetails(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-[11px] font-medium text-[#1B1B1B]"
                  >
                    <option value="">Runs ({recentRuns.length})</option>
                    {recentRuns.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.mode} &middot; {r.status}
                      </option>
                    ))}
                  </select>
                )}
                {activeRun?.status === 'completed' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() => handleExport('md')}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-[11px] font-semibold text-[#1B1B1B] hover:border-[#FF5A45] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>.MD</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() => handleExport('json')}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-[11px] font-semibold text-[#1B1B1B] hover:border-[#FF5A45] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>.JSON</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {isPolling && activeJobId && (
                  <button
                    type="button"
                    onClick={handleCancelJob}
                    className="px-3 py-2 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs font-semibold text-[#C63623] inline-flex items-center gap-1"
                  >
                    <Square className="w-3 h-3" />
                    <span>Cancel</span>
                  </button>
                )}
                <div className="flex flex-col items-end gap-1">
                  <button
                    type="button"
                    onClick={handleRunComparison}
                    disabled={isStarting || isPolling || sourceDocIds.length === 0 || targetDocIds.length === 0}
                    title={
                      sourceDocIds.length === 0 || targetDocIds.length === 0
                        ? 'Select at least one Source and one Destination document'
                        : 'Run Hybrid Comparison'
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C93B26] hover:bg-[#A92E1C] disabled:opacity-45 text-white text-xs font-semibold transition-colors"
                  >
                    {isStarting || isPolling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Zap className="w-3.5 h-3.5 fill-current" />
                    )}
                    <span>{isPolling ? `Running (${jobStage || 'processing'})` : 'Run Comparison'}</span>
                  </button>
                  {(sourceDocIds.length === 0 || targetDocIds.length === 0) && (
                    <span className="text-[11px] text-[#525049]">
                      Select both Source &amp; Destination files to run
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Center: Floating Swap Button */}
          <div className="lg:col-span-1 flex lg:flex-col items-center justify-center py-1">
            <button
              type="button"
              onClick={handleSwapSides}
              title="Swap Source and Destination documents"
              aria-label="Swap Source and Destination documents"
              className="w-10 h-10 rounded-full bg-white border border-[#E6E4DF] hover:border-[#1B1B1B] text-[#1B1B1B] flex items-center justify-center shadow-editorial transition-transform duration-300 hover:rotate-180 active:scale-95"
            >
              <ArrowLeftRight className="hidden lg:block w-4 h-4" />
              <ArrowUpDown className="lg:hidden w-4 h-4" />
            </button>
          </div>

          {/* Right: Destination Documents Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverSide('target');
            }}
            onDragLeave={() => setDragOverSide(null)}
            onDrop={(e) => {
              e.preventDefault();
              handleSideDropUpload('target', e.dataTransfer.files);
            }}
            className={`lg:col-span-5 rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 transition-colors ${
              dragOverSide === 'target' ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/20' : 'border-[#E2DFD6]'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FF5A45]" />
                  <h2 className="text-sm font-heading font-bold text-[#1B1B1B]">Destination Documents</h2>
                </div>
                <span className="text-xs font-mono font-semibold text-[#5C5B56] tabular-nums">
                  {targetDocIds.length} {targetDocIds.length === 1 ? 'file' : 'files'}
                </span>
              </div>

              <div className="rounded-2xl border border-dashed border-[#D6D3CB] bg-[#FAF9F5]/80 p-4 text-center space-y-2.5">
                <UploadCloud className="w-5 h-5 text-[#7A7870] mx-auto" />
                <div className="text-xs text-[#5C5B56]">
                  Drop here, or{' '}
                  <label className="font-semibold text-[#C63623] hover:text-[#FF5A45] underline cursor-pointer">
                    browse files
                    <input
                      type="file"
                      multiple={mode === 'one_to_many' || mode === 'many_to_many'}
                      className="hidden"
                      onChange={(e) => handleSideDropUpload('target', e.target.files)}
                    />
                  </label>
                  {uploadingSide === 'target' && <span className="ml-2 font-mono text-[#1D4ED8]">Uploading...</span>}
                </div>
                <button
                  type="button"
                  onClick={() => setShowLibraryPickerSide((prev) => (prev === 'target' ? null : 'target'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-[#E6E4DF] hover:border-[#1B1B1B] text-[11px] font-semibold text-[#1B1B1B] shadow-2xs transition-colors"
                >
                  <span>+ Add from My Documents</span>
                </button>
              </div>

              {showLibraryPickerSide === 'target' && (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] max-h-36 overflow-y-auto space-y-1">
                  {documents.length === 0 ? (
                    <div className="text-[11px] text-[#5C5B56] text-center py-2">No uploaded documents yet.</div>
                  ) : (
                    documents.map((doc) => {
                      const active = targetDocIds.includes(doc.id);
                      return (
                        <button
                          key={`pick_tgt_${doc.id}`}
                          type="button"
                          onClick={() => toggleTargetDoc(doc.id)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 ${
                            active ? 'bg-[#1B1B1B] text-white font-semibold' : 'hover:bg-white text-[#1B1B1B]'
                          }`}
                        >
                          <span className="truncate">{doc.title}</span>
                          <span className="text-[10px] font-mono shrink-0">{doc.currentVersion?.pageCount || 1}p</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              <div className="space-y-2 max-h-40 overflow-y-auto pr-0.5">
                {targetDocIds.length === 0 ? (
                  <div className="text-[11px] text-[#7A7870] px-1">No destination document selected yet.</div>
                ) : (
                  targetDocIds.map((docId) => {
                    const doc = documents.find((d) => d.id === docId);
                    if (!doc) return null;
                    return (
                      <div
                        key={`chip_tgt_${doc.id}`}
                        className="px-3 py-2.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                            <FileText className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#1B1B1B] truncate max-w-[165px]">
                                {doc.title}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#ECEAE2] text-[10px] font-mono font-semibold text-[#5C5B56] shrink-0">
                                {doc.currentVersion?.pageCount || 1}p
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-[#7A7870] truncate">
                              sha256: {doc.currentVersion?.sha256?.slice(0, 12) || doc.id.slice(0, 12)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Link
                            href={`/workspace?doc=${doc.id}`}
                            title="Inspect in Ask Doc"
                            className="p-1 text-[#5C5B56] hover:text-[#1B1B1B]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => setTargetDocIds((prev) => prev.filter((id) => id !== doc.id))}
                            aria-label={`Remove ${doc.title}`}
                            className="p-1 text-[#5C5B56] hover:text-[#C63623]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bottom Destination Footer: Web Origin Switch */}
            <div className="pt-3 border-t border-[#ECEAE2] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#1B1B1B]">
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeWebOriginSearch}
                  aria-label="Toggle Web Origin Search"
                  onClick={() => setIncludeWebOriginSearch((prev) => !prev)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    includeWebOriginSearch ? 'bg-[#FF5A45]' : 'bg-[#D6D3CB]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                      includeWebOriginSearch ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
                <span className="font-semibold ml-1">Web Search</span>
                {['Web', 'Crossref', 'OpenAlex', 'Wikipedia'].map((src) => (
                  <span
                    key={src}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                      includeWebOriginSearch ? 'bg-[#1B1B1B] text-white' : 'bg-[#F0EFEB] text-[#5C5B56]'
                    }`}
                  >
                    {src}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Active Processing Status Card */}
        {isPolling && (
          <div className="bg-white border border-[#E6E4DF] rounded-[22px] p-4 flex items-center justify-between gap-4 shadow-2xs">
            <div className="flex items-center gap-3 text-xs">
              <Loader2 className="w-4 h-4 animate-spin text-[#FF5A45]" />
              <div>
                <div className="font-semibold text-[#1B1B1B]">
                  Executing candidate retrieval &amp; passage alignment...
                </div>
                <div className="text-[#5C5B56]">
                  Stage: <span className="font-mono">{jobStage || 'queued'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3-Card Recharts Analytics Row matching Html -> Body-3.png */}
        {summary && activeRun?.status === 'completed' && isMounted && (() => {
          const totalCombinedSimilarity = Math.min(
            100,
            Math.round(summary.exactOverlapPct + summary.nearExactPct + summary.semanticSimilarityPct)
          );
          const uniquePct = Math.max(0, 100 - totalCombinedSimilarity);
          const sectionRows = (() => {
            const byPage = new Map<number, { page: string; pageNum: number; exact: number; semantic: number }>();
            for (const m of matches) {
              const cur = byPage.get(m.sourcePage) || {
                page: `Pg ${m.sourcePage}`,
                pageNum: m.sourcePage,
                exact: 0,
                semantic: 0,
              };
              if (m.matchType === 'exact' || m.matchType === 'near_exact') cur.exact += 1;
              else cur.semantic += 1;
              byPage.set(m.sourcePage, cur);
            }
            const rows = Array.from(byPage.values()).sort((a, b) => a.pageNum - b.pageNum);
            return rows.length > 0 ? rows : [{ page: 'Pg 1', pageNum: 1, exact: 0, semantic: 0 }];
          })();
          const highestMatch = matches[0] || null;

          return (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Card 1: Similarity Composition Donut with Center Percentage */}
              <div className="rounded-[22px] bg-white border border-[#E6E4DF] p-5 flex flex-col justify-between gap-4 shadow-2xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">Similarity Composition</h3>
                  <span className="text-[11px] font-mono text-[#7A7870]">{matches.length} hits</span>
                </div>

                <div className="relative h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip />
                      <Pie
                        data={[
                          { name: 'Exact Overlap', value: Math.max(0.1, summary.exactOverlapPct) },
                          { name: 'Near-Exact', value: Math.max(0.1, summary.nearExactPct) },
                          { name: 'Semantic', value: Math.max(0.1, summary.semanticSimilarityPct) },
                          { name: 'Unique Original', value: Math.max(1, uniquePct) },
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={76}
                        paddingAngle={2}
                      >
                        <Cell fill="#C93B26" />
                        <Cell fill="#A15C07" />
                        <Cell fill="#1D4ED8" />
                        <Cell fill="#1A6B4A" />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-heading font-bold text-[#1B1B1B] tabular-nums leading-none">
                      {totalCombinedSimilarity}%
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-[#C63623] mt-1">
                      Correlation
                    </span>
                    <span className="text-[10px] text-[#7A7870]">{uniquePct}% Unique</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] pt-1 border-t border-[#ECEAE2]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[#5C5B56]">
                      <span className="w-2 h-2 rounded-full bg-[#F4A938]" /> Near-Exact
                    </span>
                    <span className="font-mono font-bold text-[#1B1B1B]">{summary.nearExactPct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[#5C5B56]">
                      <span className="w-2 h-2 rounded-full bg-[#85CDAE]" /> Unique
                    </span>
                    <span className="font-mono font-bold text-[#1B1B1B]">{uniquePct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[#5C5B56]">
                      <span className="w-2 h-2 rounded-full bg-[#FF5A45]" /> Exact
                    </span>
                    <span className="font-mono font-bold text-[#1B1B1B]">{summary.exactOverlapPct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[#5C5B56]">
                      <span className="w-2 h-2 rounded-full bg-[#1D4ED8]" /> Semantic
                    </span>
                    <span className="font-mono font-bold text-[#1B1B1B]">{summary.semanticSimilarityPct}%</span>
                  </div>
                </div>
              </div>

              {/* Card 2: Section Similarity Heatmap */}
              <div className="rounded-[22px] bg-white border border-[#E6E4DF] p-5 flex flex-col justify-between gap-3 shadow-2xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">Section Similarity Heatmap</h3>
                    <span className="text-[11px] font-mono text-[#7A7870]">{contradictions.length} alerts</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#5C5B56]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#FF5A45]" /> Exact
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#1D4ED8]" /> Semantic
                    </span>
                  </div>
                </div>

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sectionRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F0EFEB" />
                      <XAxis dataKey="page" fontSize={10} stroke="#5C5B56" />
                      <YAxis fontSize={10} stroke="#5C5B56" />
                      <Tooltip />
                      <Bar dataKey="exact" name="Exact" fill="#C93B26" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="semantic" name="Semantic" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {highestMatch ? (
                  <button
                    type="button"
                    onClick={() => setSelectedMatchId(highestMatch.id)}
                    className="w-full p-2.5 rounded-xl bg-[#FFF7ED] border border-[#FDBA74]/50 flex items-center justify-between text-left text-[11px] hover:bg-[#FFEDD5] transition-colors"
                  >
                    <span className="text-[#C63623] font-medium truncate">
                      Highest Match: Page {highestMatch.sourcePage} ({Math.round(highestMatch.confidence * 100)}%)
                    </span>
                    <span className="font-semibold text-[#1B1B1B] shrink-0 ml-2">Jump &rarr;</span>
                  </button>
                ) : (
                  <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] text-[11px] text-[#5C5B56]">
                    Structural diffs: {summary.missingSectionsCount} missing &middot; {summary.uniqueSectionsCount} unique
                  </div>
                )}
              </div>

              {/* Card 3: Target File Matches + External Internet Origin Matches */}
              <div className="rounded-[22px] bg-white border border-[#E6E4DF] p-5 flex flex-col justify-between gap-4 shadow-2xs">
                <div className="space-y-3">
                  <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">Target File Matches</h3>
                  <div className="space-y-2.5">
                    {[
                      {
                        label: targetDocDetail?.title || 'Primary Target Document',
                        pct: Math.min(100, Math.round(summary.exactOverlapPct + summary.nearExactPct)),
                        bar: 'bg-[#FF5A45]',
                      },
                      {
                        label: 'Cross-Concept Semantic Overlap',
                        pct: Math.min(100, Math.round(summary.semanticSimilarityPct)),
                        bar: 'bg-[#1D4ED8]',
                      },
                    ].map((row) => (
                      <div key={row.label} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#1B1B1B] truncate">{row.label}</span>
                          <span className="font-mono font-bold text-[#C63623] shrink-0 tabular-nums">
                            {row.pct}% overlap
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F0EFEB] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${row.bar}`}
                            style={{ width: `${Math.min(100, Math.max(4, row.pct))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#ECEAE2]">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#5C5B56]">
                    <span>External Internet Origin Matches</span>
                    <span className={`w-2 h-2 rounded-full ${webOriginTrace?.result ? 'bg-[#1F7A54]' : 'bg-[#D6D3CB]'}`} />
                  </div>

                  {!includeWebOriginSearch ? (
                    <div className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] text-[11px] text-[#5C5B56]">
                      Enable <strong className="text-[#1B1B1B]">Web Search</strong> in Destination to query Crossref, OpenAlex &amp; Wikipedia.
                    </div>
                  ) : (webOriginTrace?.result?.externalMatches || []).length === 0 ? (
                    <div className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] text-[11px] text-[#5C5B56]">
                      No matching external academic or encyclopedic origins flagged.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-28 overflow-y-auto">
                      {webOriginTrace!.result!.externalMatches.slice(0, 3).map((ext, i) => (
                        <a
                          key={i}
                          href={ext.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] hover:border-[#1B1B1B] flex items-center justify-between gap-2 text-[11px] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#2563EB] truncate">{ext.title}</div>
                            <div className="text-[10px] text-[#5C5B56] font-mono">{ext.source}</div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#FFF0ED] text-[#C63623] font-mono font-bold text-[10px] shrink-0">
                            {Math.round(ext.relevanceScore * 100)}%
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Structural Diff & Contradictions Panels (when relevant) */}
        {activeRun?.status === 'completed' && (structural || contradictions.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {structural && (
              <div className="bg-white border border-[#E6E4DF] rounded-[22px] p-5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-heading font-bold text-[#1B1B1B]">Structural Heading Diff</h2>
                  <span className="text-[11px] font-mono text-[#5C5B56]">
                    Tables: {structural.counts.sourceTables} vs {structural.counts.targetTables}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-1.5">
                    <div className="font-semibold text-[#C63623]">Missing from Target ({structural.missingInTarget.length})</div>
                    {structural.missingInTarget.length === 0 ? (
                      <div className="text-[#5C5B56]">None detected</div>
                    ) : (
                      structural.missingInTarget.map((sec, idx) => (
                        <div key={idx} className="truncate">
                          &bull; {sec.heading} <span className="text-[#7A7870]">(p.{sec.page})</span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-1.5">
                    <div className="font-semibold text-[#1F7A54]">Unique in Target ({structural.uniqueToTarget.length})</div>
                    {structural.uniqueToTarget.length === 0 ? (
                      <div className="text-[#5C5B56]">None detected</div>
                    ) : (
                      structural.uniqueToTarget.map((sec, idx) => (
                        <div key={idx} className="truncate">
                          &bull; {sec.heading} <span className="text-[#7A7870]">(p.{sec.page})</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white border border-[#E6E4DF] rounded-[22px] p-5 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-heading font-bold text-[#1B1B1B] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#D97706]" />
                  <span>Contradiction Flags for Review</span>
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-[#D97706] font-semibold">
                  Review Only
                </span>
              </div>
              {contradictions.length === 0 ? (
                <div className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] text-xs text-[#5C5B56] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#1F7A54] shrink-0" />
                  <span>No diverging dates, numeric clauses, or conflicting obligations flagged across candidate passages.</span>
                </div>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {contradictions.map((c, idx) => (
                    <div key={c.matchId || idx} className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 text-xs space-y-1">
                      <div className="font-semibold text-[#1B1B1B]">{c.note}</div>
                      <div className="text-[11px] text-[#5C5B56] italic">{c.disclaimer}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Unified Bottom Synchronized Clause Comparator + Right Evidence Drawer */}
        <div className="rounded-2xl bg-white border border-[#E2DFD6] overflow-hidden">
          {/* Comparator Shared Header Bar */}
          <div className="px-5 py-3.5 bg-[#FAF9F5] border-b border-[#ECE9E0] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-base font-display font-semibold text-[#171614]">
                <ArrowLeftRight className="w-4 h-4 text-[#C93B26]" />
                <span>Synchronized Clause Comparator</span>
              </span>
              <span className="hidden sm:inline text-xs text-[#525049]">Sync Scroll</span>
            </div>

            <div className="flex items-center gap-2">
              {filteredMatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const idx = filteredMatches.findIndex((m) => m.id === selectedMatch?.id);
                    const next = filteredMatches[(idx + 1) % filteredMatches.length];
                    if (next) setSelectedMatchId(next.id);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-white border border-[#E2DFD6] hover:border-[#171614] text-xs font-semibold text-[#171614] transition-colors tabular-nums"
                >
                  Jump to next match ({Math.max(1, filteredMatches.findIndex((m) => m.id === selectedMatch?.id) + 1)}/{filteredMatches.length})
                </button>
              )}
            </div>
          </div>

          {!activeRun && !sourceDocDetail && !targetDocDetail ? (
            <div className="p-8 sm:p-10 bg-[#FAF9F5]/40">
              <div className="max-w-3xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    step: '1',
                    title: 'Add Source',
                    desc: 'Drop a reference contract, draft, or manuscript in the Source panel above.',
                    done: sourceDocIds.length > 0,
                  },
                  {
                    step: '2',
                    title: 'Add Destination',
                    desc: 'Pick the target document or revised draft to align side-by-side.',
                    done: targetDocIds.length > 0,
                  },
                  {
                    step: '3',
                    title: 'Run Hybrid Comparison',
                    desc: 'Inspect exact overlap, near-exact edits, semantic matches, and contradiction alerts.',
                    done: false,
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className={`rounded-xl border p-4 space-y-1.5 ${
                      item.done
                        ? 'bg-[#EEF7F2] border-[#B8DFCA]'
                        : 'bg-white border-[#E2DFD6]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-mono font-bold flex items-center justify-center ${
                          item.done
                            ? 'bg-[#1A6B4A] text-white'
                            : 'bg-[#F4F2EC] text-[#171614] border border-[#E2DFD6]'
                        }`}
                      >
                        {item.step}
                      </span>
                      <span className="text-xs font-semibold text-[#171614]">{item.title}</span>
                    </div>
                    <p className="text-[11px] text-[#525049] leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Mobile Clause Pane Toggle (< lg) */}
              <div className="lg:hidden px-4 py-2 bg-[#FAF9F5] border-b border-[#ECE9E0] flex items-center gap-1.5">
                {([
                  { id: 'source', label: 'Source Pane' },
                  { id: 'target', label: 'Destination Pane' },
                  { id: 'both', label: 'Both Stacked' },
                ] as const).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setMobileClausePane(p.id)}
                    className={`flex-1 py-1.5 px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                      mobileClausePane === p.id ? 'bg-[#171614] text-white' : 'bg-[#EFECE4] text-[#525049]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* 3-Column Unified Comparator & Evidence Drawer */}
              <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[380px] lg:h-[500px] divide-y lg:divide-y-0 lg:divide-x divide-[#ECE9E0]">
                {/* Col 1: Source Document Pane */}
                <div
                  className={`lg:col-span-4 flex-col overflow-hidden ${
                    mobileClausePane === 'target' ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  <div className="px-4 py-3 bg-white border-b border-[#ECE9E0] flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#171614] shrink-0" />
                      <span className="text-xs font-semibold text-[#171614] truncate">
                        {sourceDocDetail?.title || 'Source Document'}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#525049] font-mono shrink-0 tabular-nums">
                      {selectedMatch ? `Page ${selectedMatch.sourcePage}` : `${sourceDocDetail?.currentVersion?.pageCount || 0} pages`}
                    </span>
                  </div>
                  {renderDocumentPages(
                    sourceDocDetail,
                    selectedMatch?.sourceExcerpt,
                    selectedMatch?.sourcePage,
                    selectedMatch?.matchType,
                    sourceHighlightRef,
                    'Source'
                  )}
                </div>

                {/* Col 2: Target Document Pane */}
                <div
                  className={`lg:col-span-4 flex-col overflow-hidden ${
                    mobileClausePane === 'source' ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  <div className="px-4 py-3 bg-white border-b border-[#ECE9E0] flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#C93B26] shrink-0" />
                      <span className="text-xs font-semibold text-[#171614] truncate">
                        {targetDocDetail?.title || 'Destination Document'}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#525049] font-mono shrink-0 tabular-nums">
                      {selectedMatch ? `Page ${selectedMatch.targetPage}` : `${targetDocDetail?.currentVersion?.pageCount || 0} pages`}
                    </span>
                  </div>
                  {renderDocumentPages(
                    targetDocDetail,
                    selectedMatch?.targetExcerpt,
                    selectedMatch?.targetPage,
                    selectedMatch?.matchType,
                    targetHighlightRef,
                    'Target'
                  )}
                </div>

                {/* Col 3: Integrated Evidence Drawer (Clean Wrapping Pills, Zero Clipping) */}
                <div className="lg:col-span-4 flex flex-col bg-[#FAF9F5]/60 overflow-hidden">
                  <div className="px-4 py-3 bg-white border-b border-[#ECE9E0] space-y-2.5 shrink-0">
                    <div className="text-sm font-display font-semibold text-[#171614]">Evidence Drawer</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {(['all', 'exact', 'near_exact', 'semantic', 'modified'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setMatchFilter(cat)}
                          className={`px-2.5 py-1 rounded-full font-semibold whitespace-nowrap transition-colors ${
                            matchFilter === cat
                              ? 'bg-[#171614] text-white'
                              : 'bg-[#EFECE4] text-[#525049] hover:text-[#171614]'
                          }`}
                        >
                          {cat === 'all' ? `All (${matches.length})` : MATCH_STYLE[cat].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                    {filteredMatches.length === 0 ? (
                      <div className="p-4 text-center text-xs text-[#525049]">
                        {activeRun?.status === 'completed'
                          ? `No ${matchFilter === 'all' ? '' : matchFilter} passages flagged.`
                          : 'Click Run Comparison above to inspect clause-level evidence and citations.'}
                      </div>
                    ) : (
                      filteredMatches.map((m, idx) => {
                        const st = MATCH_STYLE[m.matchType];
                        const active = (selectedMatch?.id || '') === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedMatchId(m.id)}
                            className={`w-full text-left p-3 rounded-xl border transition-all space-y-1.5 ${
                              active
                                ? 'bg-white border-[#C93B26] ring-1 ring-[#C93B26]/20'
                                : 'bg-white border-[#E2DFD6] hover:border-[#171614]/30'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px]">
                              <span className={`px-2 py-0.5 rounded-full border font-bold uppercase ${st.badge}`}>
                                {st.label} #{idx + 1}
                              </span>
                              <span className="font-mono font-bold text-[#171614] tabular-nums">
                                {(m.confidence * 100).toFixed(0)}%
                              </span>
                            </div>
                            <p className="text-xs text-[#171614] line-clamp-2 font-display leading-relaxed">
                              {m.sourceExcerpt}
                            </p>
                            <div className="flex items-center justify-between text-[10px] font-mono text-[#525049]">
                              <span>Src p.{m.sourcePage} &rarr; Tgt p.{m.targetPage}</span>
                              <span className="font-sans font-semibold text-[#C93B26]">Inspect &rarr;</span>
                            </div>
                          </button>
                        );
                      })
                    )}

                    <div className="p-3 rounded-xl bg-[#EFECE4]/80 border border-[#E2DFD6] text-[11px] text-[#525049] leading-relaxed">
                      <strong className="text-[#171614] block mb-0.5">Legal &amp; Academic Notice</strong>
                      Semantic matches and web origin hits provide evidence for human review and attorney inspection, not definitive proof of infringement.
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {activeRun?.status === 'failed' && !isPolling && (
          <div className="bg-white border border-[#FF5A45]/40 rounded-[22px] p-4 flex items-center justify-between text-xs shadow-2xs">
            <div className="flex items-center gap-2 text-[#C63623]">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{activeRun.summary?.error || 'Comparison failed.'}</span>
            </div>
            <button
              type="button"
              onClick={handleRunComparison}
              className="px-3.5 py-1.5 rounded-xl bg-[#FF5A45] text-white font-semibold"
            >
              Retry Comparison
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
