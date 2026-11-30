'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  FileText,
  GitCompareArrows,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import {
  api,
  ApiError,
  ComparisonMatch,
  ComparisonMatchType,
  ComparisonMode,
  ComparisonRun,
  DocumentRecord,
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
    badge: 'bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]',
    box: 'bg-[#F5F3FF] border-[#DDD6FE]',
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
        <div className="flex-1 flex items-center justify-center p-6 text-xs text-text-muted">
          Select a {sideLabel.toLowerCase()} document to preview its extracted pages.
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
                    className={`my-2 p-2.5 rounded-xl border ${style.box} text-text-main`}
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
      <div className="bg-surface border-b border-border-default px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <GitCompareArrows className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-heading font-bold text-text-main tracking-tight">
              Hybrid Document Comparison &amp; Diff
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-surface-subtle text-text-main font-medium border border-border-default tabular-nums">
              {isGuest
                ? `Guest limit: max ${maxDocsAllowed} docs • ${quotas?.remaining?.comparisons ?? 2}/${quotas?.policy?.maxComparisonsPerDay ?? 2} runs left`
                : `Registered: up to ${maxDocsAllowed} docs • ${quotas?.remaining?.comparisons ?? 25}/${quotas?.policy?.maxComparisonsPerDay ?? 25} runs left`}
            </span>
          </div>
          <p className="text-xs text-text-muted mt-0.5">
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
      <div className="flex-1 p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Methodology Notice */}
        <div className="p-3.5 bg-surface-subtle border border-border-default rounded-[22px] flex items-start gap-2.5 text-xs text-text-main">
          <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong className="font-semibold">Methodology Notice:</strong> Similarity metrics report deterministic lexical overlap,
            structural diffs, and embedding similarity; semantic similarity indicates shared topic or meaning and is{' '}
            <em>not</em> proof of copying or misconduct.
          </div>
        </div>

        {/* Empty State when fewer than 2 documents uploaded */}
        {documents.length < 2 ? (
          <div className="bg-surface border border-border-default rounded-[22px] p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-heading font-bold text-text-main">
                Upload at least 2 documents to run a comparison
              </h2>
              <p className="text-xs text-text-muted">
                You currently have {documents.length} {documents.length === 1 ? 'document' : 'documents'} in this workspace.
                Upload a second document in the Library to align passages, compare versions, or inspect structural diffs.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <Link
                href="/workspace/library"
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover transition-colors"
              >
                Go to Document Library
              </Link>
              <button
                type="button"
                onClick={() => refreshDocuments()}
                className="px-3.5 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Guest Tier Inline Upgrade Banner OR Error Banner */}
            {(guestBlockedSelection || errorBanner) && (
              <div className="bg-surface border border-primary/40 rounded-[22px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-2.5 text-xs">
                  <ShieldAlert className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold text-text-main">
                      {errorBanner?.message ||
                        'Guest sessions are limited to 1:1, Version Diff, or single-pair Cross-Language comparisons (max 2 documents).'}
                    </div>
                    {(guestBlockedSelection || errorBanner?.upgradePrompt) && (
                      <div className="text-text-muted">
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
                      className="px-3 py-1.5 text-xs rounded-lg border border-border-default bg-canvas text-text-main w-48"
                    />
                    <button
                      type="submit"
                      disabled={upgradeLoading}
                      className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-hover disabled:opacity-60"
                    >
                      {upgradeLoading ? 'Linking...' : 'Upgrade Free'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Document Picker & Run Controls */}
            <div className="bg-surface border border-border-default rounded-[22px] p-5 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-start">
                {/* Source Picker */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-text-main">
                    <span>Source Document{mode === 'many_to_many' ? '(s)' : ''}</span>
                    <span className="text-[11px] font-normal text-text-muted tabular-nums">
                      {sourceDocIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {documents.map((doc) => {
                      const active = sourceDocIds.includes(doc.id);
                      return (
                        <button
                          key={`src_${doc.id}`}
                          type="button"
                          onClick={() => toggleSourceDoc(doc.id)}
                          className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-primary-soft border-primary text-text-main font-semibold'
                              : 'bg-canvas border-border-subtle text-text-muted hover:text-text-main'
                          }`}
                        >
                          <span className="truncate flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 shrink-0 text-primary" />
                            <span className="truncate">{doc.title}</span>
                          </span>
                          <span className="text-[10px] font-mono shrink-0">
                            v{doc.currentVersionNumber} • {doc.currentVersion?.pageCount || 1}p
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Swap Action */}
                <div className="lg:col-span-1 flex lg:flex-col items-center justify-center pt-5">
                  <button
                    type="button"
                    onClick={handleSwapSides}
                    title="Swap source and target"
                    className="p-2 rounded-xl bg-surface-subtle border border-border-default text-text-main hover:border-primary transition-colors"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Target Picker */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-text-main">
                    <span>Target Document{mode === 'one_to_many' || mode === 'many_to_many' ? '(s)' : ''}</span>
                    <span className="text-[11px] font-normal text-text-muted tabular-nums">
                      {targetDocIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {documents.map((doc) => {
                      const active = targetDocIds.includes(doc.id);
                      return (
                        <button
                          key={`tgt_${doc.id}`}
                          type="button"
                          onClick={() => toggleTargetDoc(doc.id)}
                          className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-[#F5F3FF] border-violet text-text-main font-semibold'
                              : 'bg-canvas border-border-subtle text-text-muted hover:text-text-main'
                          }`}
                        >
                          <span className="truncate flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 shrink-0 text-[#7C3AED]" />
                            <span className="truncate">{doc.title}</span>
                          </span>
                          <span className="text-[10px] font-mono shrink-0">
                            v{doc.currentVersionNumber} • {doc.currentVersion?.pageCount || 1}p
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Action Bar & History Selector */}
              <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRunComparison}
                    disabled={isStarting || isPolling}
                    className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover disabled:opacity-50 flex items-center gap-2 transition-colors"
                  >
                    {isStarting || isPolling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>{isPolling ? `Running (${jobStage || 'processing'})` : 'Run Hybrid Comparison'}</span>
                  </button>

                  {isPolling && activeJobId && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-danger flex items-center gap-1.5"
                    >
                      <Square className="w-3 h-3" />
                      Cancel
                    </button>
                  )}

                  {(activeRun?.status === 'failed' || activeRun?.status === 'cancelled') && !isPolling && (
                    <button
                      type="button"
                      onClick={handleRunComparison}
                      className="px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {recentRuns.length > 0 && (
                    <select
                      aria-label="Load previous comparison run"
                      value={activeRun?.id || ''}
                      onChange={(e) => e.target.value && loadCompletedRunDetails(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-canvas border border-border-default text-xs text-text-main"
                    >
                      <option value="">Recent runs ({recentRuns.length})</option>
                      {recentRuns.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.mode} • {r.status} • {new Date(r.createdAt).toLocaleTimeString()}
                        </option>
                      ))}
                    </select>
                  )}

                  {activeRun && activeRun.status === 'completed' && (
                    <>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => handleExport('md')}
                        className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main hover:border-primary flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export .md
                      </button>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => handleExport('json')}
                        className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main hover:border-primary flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export .json
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Active Processing Status Card */}
            {isPolling && (
              <div className="bg-surface border border-border-default rounded-[22px] p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  <div>
                    <div className="font-semibold text-text-main">
                      Executing candidate retrieval &amp; passage alignment...
                    </div>
                    <div className="text-text-muted">
                      Stage: <span className="font-mono">{jobStage || 'queued'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Five Distinct Signal Breakdown Cards (Completed Run) */}
            {summary && activeRun?.status === 'completed' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Exact Overlap</div>
                  <div className="text-2xl font-heading font-bold text-[#2563EB] tabular-nums">
                    {summary.exactOverlapPct}%
                  </div>
                  <div className="text-xs text-text-muted">{summary.matchCounts?.exact ?? 0} verbatim passages</div>
                </div>

                <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Near-Exact</div>
                  <div className="text-2xl font-heading font-bold text-[#7C3AED] tabular-nums">
                    {summary.nearExactPct}%
                  </div>
                  <div className="text-xs text-text-muted">{summary.matchCounts?.near_exact ?? 0} lightly edited</div>
                </div>

                <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Semantic Match</div>
                  <div className="text-2xl font-heading font-bold text-[#0D9488] tabular-nums">
                    {summary.semanticSimilarityPct}%
                  </div>
                  <div className="text-xs text-text-muted">{summary.matchCounts?.semantic ?? 0} related topics</div>
                </div>

                <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Structural Diff</div>
                  <div className="text-2xl font-heading font-bold text-text-main tabular-nums">
                    {summary.uniqueSectionsCount}
                  </div>
                  <div className="text-xs text-text-muted">
                    {summary.missingSectionsCount} missing • {structural?.uniqueToTarget?.length ?? 0} unique target
                  </div>
                </div>

                <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Contradictions</div>
                  <div className="text-2xl font-heading font-bold text-[#D97706] tabular-nums">
                    {contradictions.length}
                  </div>
                  <div className="text-xs text-text-muted">Diverging dates / obligations</div>
                </div>
              </div>
            )}

            {/* Structural Diff & Contradictions Panels */}
            {activeRun?.status === 'completed' && (structural || contradictions.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Structural Diff Card */}
                {structural && (
                  <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-heading font-bold text-text-main">Structural Heading Diff</h2>
                      <span className="text-[11px] font-mono text-text-muted">
                        Tables: {structural.counts.sourceTables} vs {structural.counts.targetTables}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-canvas border border-border-subtle space-y-1.5">
                        <div className="font-semibold text-danger">Missing from Target ({structural.missingInTarget.length})</div>
                        {structural.missingInTarget.length === 0 ? (
                          <div className="text-text-muted">None detected</div>
                        ) : (
                          structural.missingInTarget.map((sec, idx) => (
                            <div key={idx} className="truncate">
                              • {sec.heading} <span className="text-text-muted">(p.{sec.page})</span>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="p-3 rounded-xl bg-canvas border border-border-subtle space-y-1.5">
                        <div className="font-semibold text-success">Unique in Target ({structural.uniqueToTarget.length})</div>
                        {structural.uniqueToTarget.length === 0 ? (
                          <div className="text-text-muted">None detected</div>
                        ) : (
                          structural.uniqueToTarget.map((sec, idx) => (
                            <div key={idx} className="truncate">
                              • {sec.heading} <span className="text-text-muted">(p.{sec.page})</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Contradiction Review Flags */}
                <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-heading font-bold text-text-main flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#D97706]" />
                      Contradiction Flags for Review
                    </h2>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-[#D97706] font-semibold">
                      Review Only
                    </span>
                  </div>
                  {contradictions.length === 0 ? (
                    <div className="p-3 rounded-xl bg-canvas border border-border-subtle text-xs text-text-muted flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                      No diverging dates, numeric clauses, or conflicting obligations flagged across candidate passages.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {contradictions.map((c, idx) => (
                        <div key={c.matchId || idx} className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 text-xs space-y-1">
                          <div className="font-semibold text-text-main">{c.note}</div>
                          <div className="text-[11px] text-text-muted italic">{c.disclaimer}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Match Evidence Filter & Cards */}
            {activeRun?.status === 'completed' && (
              <div className="bg-surface border border-border-default rounded-[22px] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-heading font-bold text-text-main">
                    Evidence Passages ({filteredMatches.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(['all', 'exact', 'near_exact', 'semantic', 'modified'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setMatchFilter(cat)}
                        className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                          matchFilter === cat
                            ? 'bg-ink text-ivory border-ink'
                            : 'bg-canvas border-border-default text-text-muted hover:text-text-main'
                        }`}
                      >
                        {cat === 'all' ? 'All' : MATCH_STYLE[cat].label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredMatches.length === 0 ? (
                  <div className="p-6 text-center text-xs text-text-muted border border-dashed border-border-default rounded-xl">
                    No matching passages met the {matchFilter === 'all' ? 'similarity' : matchFilter} threshold between these documents.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
                    {filteredMatches.map((m, idx) => {
                      const st = MATCH_STYLE[m.matchType];
                      const active = (selectedMatch?.id || '') === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMatchId(m.id)}
                          className={`text-left p-3 rounded-xl border transition-colors space-y-1.5 ${
                            active ? 'border-primary bg-primary-soft/50' : 'border-border-default bg-canvas hover:border-primary/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${st.badge}`}>
                              #{idx + 1} • {st.label}
                            </span>
                            <span className="text-[11px] font-mono text-text-muted tabular-nums">
                              {(m.confidence * 100).toFixed(0)}% conf
                            </span>
                          </div>
                          <div className="text-xs text-text-main line-clamp-2 font-serif">
                            {m.sourceExcerpt}
                          </div>
                          <div className="text-[11px] text-text-muted flex items-center justify-between">
                            <span>Src p.{m.sourcePage}</span>
                            <span>Tgt p.{m.targetPage}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Side-by-Side Synchronized Dual Document Viewer */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 h-[460px]">
              <div className="bg-surface rounded-[22px] border border-border-default flex flex-col overflow-hidden">
                <div className="px-4 py-3 bg-surface-subtle border-b border-border-subtle flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-xs font-semibold text-text-main truncate">
                      {sourceDocDetail?.title || 'Source Document'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-primary-soft text-primary font-mono">
                      Source
                    </span>
                  </div>
                  <span className="text-[11px] text-text-muted font-mono">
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

              <div className="bg-surface rounded-[22px] border border-border-default flex flex-col overflow-hidden">
                <div className="px-4 py-3 bg-surface-subtle border-b border-border-subtle flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#7C3AED] shrink-0" />
                    <span className="text-xs font-semibold text-text-main truncate">
                      {targetDocDetail?.title || 'Target Document'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#F5F3FF] text-[#7C3AED] font-mono">
                      Target
                    </span>
                  </div>
                  <span className="text-[11px] text-text-muted font-mono">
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
            </div>
          </>
        )}

        {activeRun?.status === 'failed' && !isPolling && (
          <div className="bg-surface border border-danger/40 rounded-[22px] p-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-danger">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{activeRun.summary?.error || 'Comparison failed.'}</span>
            </div>
            <button
              type="button"
              onClick={handleRunComparison}
              className="px-3 py-1.5 rounded-lg bg-primary text-white font-semibold"
            >
              Retry Comparison
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
