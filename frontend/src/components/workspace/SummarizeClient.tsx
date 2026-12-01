'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MessageSquare,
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
  LanguageOption,
  SummaryLengthPreset,
  SummaryRun,
  SummaryStyle,
} from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const STYLE_OPTIONS: Array<{ id: SummaryStyle; title: string; desc: string }> = [
  { id: 'executive', title: 'Executive Brief', desc: 'Concise takeaways & leadership digest' },
  { id: 'detailed', title: 'Detailed Breakdown', desc: 'Deep structured analysis across sections' },
  { id: 'action_items', title: 'Action Items & Risks', desc: 'Deadlines, duties, and risk flags' },
  { id: 'multi_doc_synthesis', title: 'Multi-Doc Synthesis', desc: 'Cross-document findings & metrics' },
];

const LENGTH_OPTIONS: Array<{ id: SummaryLengthPreset; label: string }> = [
  { id: 'concise', label: 'Concise' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'comprehensive', label: 'Comprehensive' },
];

const DEFAULT_OUTPUT_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', group: 'indian' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', group: 'indian' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', group: 'indian' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', group: 'indian' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', group: 'indian' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', group: 'indian' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', group: 'global' },
  { code: 'fr', name: 'French', nativeName: 'Français', group: 'global' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', group: 'global' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', group: 'global' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', group: 'global' },
  { code: 'zh', name: 'Chinese', nativeName: '中文', group: 'global' },
];

export interface SummarizeClientProps {
  onTranslateHandoff?: (summary: SummaryRun, sourceDocIds: string[]) => void;
}

export const SummarizeClient: React.FC<SummarizeClientProps> = ({ onTranslateHandoff }) => {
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

  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [style, setStyle] = useState<SummaryStyle>('executive');
  const [lengthPreset, setLengthPreset] = useState<SummaryLengthPreset>('balanced');
  const [outputLanguage, setOutputLanguage] = useState<string>('en');

  const [recentSummaries, setRecentSummaries] = useState<SummaryRun[]>([]);
  const [activeSummary, setActiveSummary] = useState<SummaryRun | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStage, setJobStage] = useState<string>('');
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    upgradePrompt?: boolean;
  } | null>(null);
  const [upgradeEmail, setUpgradeEmail] = useState<string>('');
  const [upgradeLoading, setUpgradeLoading] = useState<boolean>(false);

  const pollAbortRef = useRef<boolean>(false);
  const isGuest = user?.isAnonymous ?? quotas?.isAnonymous ?? true;
  const maxDocsAllowed = quotas?.policy?.maxDocsPerSummary ?? (isGuest ? 2 : 100);
  const guestBlockedSelection = isGuest && selectedDocIds.length > 2;

  useEffect(() => {
    if (documents.length > 0 && selectedDocIds.length === 0) {
      setSelectedDocIds([documents[0].id]);
    }
  }, [documents, selectedDocIds.length]);

  const loadHistory = useCallback(async () => {
    if (authStatus !== 'ready') return;
    try {
      const res = await api.summaries.list(15, 0);
      setRecentSummaries(res.summaries || []);
    } catch {
      // Non-fatal
    }
  }, [authStatus]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    return () => {
      pollAbortRef.current = true;
    };
  }, []);

  const loadSummaryDetails = useCallback(async (summaryId: string) => {
    const res = await api.summaries.get(summaryId);
    setActiveSummary(res.summary);
    return res.summary;
  }, []);

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const pollSummaryJob = async (summaryId: string, jobId: string) => {
    pollAbortRef.current = false;
    setIsPolling(true);
    let triggered = false;

    try {
      for (let i = 0; i < 60; i++) {
        if (pollAbortRef.current) return;

        const job = await api.jobs.get(jobId);
        setJobStage(job.stage || job.status);

        if (job.status === 'succeeded' || job.status === 'completed') {
          await loadSummaryDetails(summaryId);
          await Promise.all([loadHistory(), refreshQuotas()]);
          return;
        }

        if (job.status === 'failed' || job.status === 'cancelled') {
          await loadSummaryDetails(summaryId);
          setErrorBanner({
            message:
              job.status === 'cancelled'
                ? 'Summarization job was cancelled.'
                : job.errorMessage || 'Summarization failed.',
          });
          return;
        }

        if (i === 1 && !triggered && job.status === 'queued') {
          triggered = true;
          fetch('/api/v1/dev/trigger-worker', { method: 'POST' }).catch(() => {});
        }

        await new Promise((r) => setTimeout(r, 900));
      }
      setErrorBanner({ message: 'Summary job timed out while polling.' });
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Polling failed.' });
    } finally {
      setIsPolling(false);
    }
  };

  const handleGenerateSummary = async () => {
    setErrorBanner(null);
    if (selectedDocIds.length === 0) {
      setErrorBanner({ message: 'Select at least one document to summarize.' });
      return;
    }

    setIsStarting(true);
    try {
      const created = await api.summaries.create({
        documentIds: selectedDocIds,
        style,
        lengthPreset,
        outputLanguage,
      });

      setActiveJobId(created.jobId);
      setJobStage('queued');
      await loadSummaryDetails(created.summaryId);
      await refreshQuotas();
      await pollSummaryJob(created.summaryId, created.jobId);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorBanner({
          message: err.message,
          upgradePrompt: Boolean(err.quotaInfo?.upgradePrompt),
        });
      } else {
        setErrorBanner({
          message: err instanceof Error ? err.message : 'Failed to start summary job.',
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
      if (activeSummary) {
        await loadSummaryDetails(activeSummary.id);
      }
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

  const handleCopySummary = async () => {
    if (!activeSummary?.summaryPayload) return;
    const p = activeSummary.summaryPayload;
    const text = [
      p.overview,
      '',
      ...(p.keyFindings || []).map((f, idx) => `${idx + 1}. ${f.point}`),
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExport = async (fmt: 'md' | 'json' | 'txt') => {
    if (!activeSummary) return;
    try {
      const body = await api.summaries.exportReport(activeSummary.id, fmt);
      const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `docxcheck-summary-${activeSummary.style}-${activeSummary.id.slice(0, 8)}.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Export failed.' });
    }
  };

  const payload = activeSummary?.summaryPayload || null;
  const citationMap = useMemo(
    () => new Map((activeSummary?.citations || []).map((c) => [c.index, c])),
    [activeSummary]
  );

  if (authStatus === 'loading' || (documentsLoading && documents.length === 0)) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 bg-canvas">
        <div className="flex flex-col items-center gap-3 text-text-muted text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span>Loading summarization engine &amp; workspace documents...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-canvas">
      {/* Header */}
      <div className="bg-surface border-b border-border-default px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-heading font-bold text-text-main tracking-tight">
              Multi-Document Summarization &amp; Synthesis
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-surface-subtle text-text-main font-medium border border-border-default tabular-nums">
              {isGuest
                ? `Guest: max ${maxDocsAllowed} docs/summary • ${quotas?.remaining?.summaries ?? 2}/${quotas?.policy?.maxSummariesPerDay ?? 2} runs left`
                : `Registered: up to ${maxDocsAllowed} docs • ${quotas?.remaining?.summaries ?? 30}/${quotas?.policy?.maxSummariesPerDay ?? 30} runs left`}
            </span>
          </div>
          <p className="text-xs text-text-muted mt-0.5">
            Generate executive briefs, detailed breakdowns, action-item audits, or multilingual synthesis backed by verified citations.
          </p>
        </div>

        <Link
          href="/workspace"
          className="px-3.5 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main hover:border-primary flex items-center gap-1.5 self-start lg:self-auto"
        >
          <MessageSquare className="w-3.5 h-3.5 text-primary" />
          <span>Continue in Ask Doc</span>
        </Link>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-6 space-y-6 max-w-7xl w-full mx-auto">
        {documents.length === 0 ? (
          <div className="bg-surface border border-border-default rounded-[22px] p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-heading font-bold text-text-main">Upload documents to summarize</h2>
              <p className="text-xs text-text-muted">
                Upload PDF, DOCX, TXT, or CSV documents in your Library to generate cited multi-document briefs.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <Link
                href="/workspace/library"
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover"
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
            {(guestBlockedSelection || errorBanner) && (
              <div className="bg-surface border border-primary/40 rounded-[22px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-2.5 text-xs">
                  <ShieldAlert className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold text-text-main">
                      {errorBanner?.message ||
                        `Guest sessions allow up to ${maxDocsAllowed} documents per summary (${selectedDocIds.length} selected).`}
                    </div>
                    {(guestBlockedSelection || errorBanner?.upgradePrompt) && (
                      <div className="text-text-muted">
                        Link your email to synthesize up to 100 documents together and get 30 daily summaries.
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
                      className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold"
                    >
                      {upgradeLoading ? 'Linking...' : 'Upgrade Free'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Controls Card */}
            <div className="bg-surface border border-border-default rounded-[22px] p-5 space-y-5">
              {/* Multi-Doc Checkbox Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-text-main">
                  <span>Select Documents ({selectedDocIds.length} selected)</span>
                  <button
                    type="button"
                    onClick={() => setSelectedDocIds(documents.slice(0, isGuest ? 2 : documents.length).map((d) => d.id))}
                    className="text-[11px] text-primary hover:underline font-medium"
                  >
                    Select {isGuest ? 'up to 2' : 'all'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                  {documents.map((doc) => {
                    const checked = selectedDocIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-primary-soft border-primary text-text-main font-semibold'
                            : 'bg-canvas border-border-subtle text-text-muted hover:text-text-main'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDocSelection(doc.id)}
                          className="rounded text-primary"
                        />
                        <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate flex-1">{doc.title}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Style Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStyle(opt.id)}
                    className={`p-3 rounded-xl border text-left transition-colors space-y-1 ${
                      style === opt.id
                        ? 'bg-ink text-ivory border-ink'
                        : 'bg-canvas border-border-default text-text-main hover:border-primary'
                    }`}
                  >
                    <div className="text-xs font-heading font-bold">{opt.title}</div>
                    <div className={`text-[11px] ${style === opt.id ? 'text-ivory/80' : 'text-text-muted'}`}>
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>

              {/* Length Toggle, Language & Run Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-border-subtle text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-border-subtle">
                    {LENGTH_OPTIONS.map((len) => (
                      <button
                        key={len.id}
                        type="button"
                        onClick={() => setLengthPreset(len.id)}
                        className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                          lengthPreset === len.id ? 'bg-surface text-text-main shadow-xs' : 'text-text-muted'
                        }`}
                      >
                        {len.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-text-main">Output Language:</span>
                    <select
                      aria-label="Summary output language"
                      value={outputLanguage}
                      onChange={(e) => setOutputLanguage(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-border-default bg-canvas text-text-main"
                    >
                      {DEFAULT_OUTPUT_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.name} ({l.nativeName})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateSummary}
                    disabled={isStarting || isPolling || selectedDocIds.length === 0}
                    className="px-4 py-2 rounded-xl bg-primary text-white font-semibold hover:bg-primary-hover disabled:opacity-50 flex items-center gap-2"
                  >
                    {isStarting || isPolling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{isPolling ? `Summarizing (${jobStage || 'processing'})` : 'Generate Summary'}</span>
                  </button>

                  {isPolling && activeJobId && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="px-3 py-2 rounded-xl bg-surface-subtle border border-border-default font-semibold text-danger flex items-center gap-1.5"
                    >
                      <Square className="w-3 h-3" />
                      Cancel
                    </button>
                  )}

                  {recentSummaries.length > 0 && (
                    <select
                      aria-label="Recent summary runs"
                      value={activeSummary?.id || ''}
                      onChange={(e) => e.target.value && loadSummaryDetails(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-canvas border border-border-default text-text-main"
                    >
                      <option value="">Recent ({recentSummaries.length})</option>
                      {recentSummaries.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.style} • {s.outputLanguage} • {s.status}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Completed Summary Output Canvas */}
            {payload && activeSummary?.status === 'completed' && (
              <div className="space-y-4">
                <div className="bg-surface border border-border-default rounded-[22px] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-3">
                    <div>
                      <h2 className="text-base font-heading font-bold text-text-main capitalize">
                        {activeSummary.style.replace(/_/g, ' ')} Summary ({activeSummary.outputLanguage.toUpperCase()})
                      </h2>
                      <div className="text-xs text-text-muted">
                        Synthesized across {payload.documentCount} workspace document(s) • {activeSummary.citations.length} verified citations
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={handleCopySummary}
                        className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-border-default font-semibold text-text-main flex items-center gap-1.5"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                      {(['md', 'json', 'txt'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => handleExport(fmt)}
                          className="px-2.5 py-1.5 rounded-xl bg-surface-subtle border border-border-default font-semibold text-text-main hover:border-primary flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>{fmt.toUpperCase()}</span>
                        </button>
                      ))}
                      {onTranslateHandoff && activeSummary && (
                        <button
                          type="button"
                          onClick={() => onTranslateHandoff(activeSummary, selectedDocIds)}
                          className="px-3 py-1.5 rounded-xl bg-[#1B1B1B] text-white font-semibold hover:bg-black flex items-center gap-1.5 shadow-2xs"
                        >
                          <span>Translate This Summary →</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Overview */}
                  <div className="text-sm leading-relaxed text-text-main">{payload.overview}</div>

                  {/* Key Findings */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-heading font-bold uppercase tracking-wider text-text-muted">
                      Key Findings
                    </h3>
                    <div className="space-y-2">
                      {(payload.keyFindings || []).map((f, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-canvas border border-border-subtle text-xs space-y-1.5">
                          <div className="text-text-main leading-relaxed">{f.point}</div>
                          {f.citations?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {f.citations.map((cIdx) => {
                                const cit = citationMap.get(cIdx);
                                return (
                                  <span
                                    key={cIdx}
                                    className="px-2 py-0.5 rounded-full bg-primary-soft text-primary font-mono text-[10px]"
                                  >
                                    [{cIdx}] {cit ? `${cit.documentTitle} p.${cit.page}` : ''}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Key Metrics & Dates */}
                  {(payload.keyMetricsAndDates || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-heading font-bold uppercase tracking-wider text-text-muted">
                        Key Metrics &amp; Dates
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-surface-subtle text-left">
                              <th className="p-2 border border-border-default">Label</th>
                              <th className="p-2 border border-border-default">Value</th>
                              <th className="p-2 border border-border-default">Citation</th>
                            </tr>
                          </thead>
                          <tbody>
                            {payload.keyMetricsAndDates.map((m, i) => (
                              <tr key={i}>
                                <td className="p-2 border border-border-default font-medium">{m.label}</td>
                                <td className="p-2 border border-border-default font-mono">{m.value}</td>
                                <td className="p-2 border border-border-default font-mono">
                                  {m.citation ? `[${m.citation}]` : '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Risks or Actions */}
                  {(payload.risksOrActions || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-heading font-bold uppercase tracking-wider text-text-muted">
                        Risks &amp; Action Items
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {payload.risksOrActions.map((r, i) => (
                          <div key={i} className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs space-y-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-[#D97706]">
                              {r.type}
                            </span>
                            <div className="text-text-main">{r.item}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Limitations Box */}
                  {(payload.limitations || []).length > 0 && (
                    <div className="p-3.5 rounded-xl bg-surface-subtle border border-border-default text-xs text-text-muted flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold text-text-main">Scope &amp; Limitations</div>
                        {payload.limitations.map((l, i) => (
                          <div key={i}>• {l}</div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSummary?.status === 'failed' && !isPolling && (
              <div className="bg-surface border border-danger/40 rounded-[22px] p-4 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-danger">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{activeSummary.summaryPayload?.error || 'Summarization job failed.'}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateSummary}
                  className="px-3 py-1.5 rounded-lg bg-primary text-white font-semibold"
                >
                  Retry
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
