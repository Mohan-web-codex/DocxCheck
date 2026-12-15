'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Languages,
  Loader2,
  Paperclip,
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
  const [uploading, setUploading] = useState<boolean>(false);
  const [showDocPicker, setShowDocPicker] = useState<boolean>(false);
  const [canvasTab, setCanvasTab] = useState<'structured' | 'citations' | 'risks'>('structured');

  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    upgradePrompt?: boolean;
  } | null>(null);
  const [upgradeEmail, setUpgradeEmail] = useState<string>('');
  const [upgradeLoading, setUpgradeLoading] = useState<boolean>(false);

  const pollAbortRef = useRef<boolean>(false);
  const isGuest = user?.isAnonymous ?? quotas?.isAnonymous ?? true;
  const maxDocsAllowed = quotas?.policy?.maxDocsPerSummary ?? 100;
  const guestBlockedSelection = false;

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
      <div className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto bg-[#FBF9F5]">
        <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start">
          <div className="rounded-[16px] bg-white border border-[#E6E2D8] p-5 space-y-4">
            <div className="h-5 w-32 rounded bg-[#F3F0E8] animate-pulse" />
            <div className="h-24 rounded-xl bg-[#F3F0E8] animate-pulse" />
            <div className="space-y-2">
              <div className="h-12 rounded-xl bg-[#F3F0E8] animate-pulse" />
              <div className="h-12 rounded-xl bg-[#F3F0E8] animate-pulse" />
              <div className="h-12 rounded-xl bg-[#F3F0E8] animate-pulse" />
            </div>
            <div className="h-10 rounded-full bg-[#F3F0E8] animate-pulse" />
          </div>
          <div className="rounded-[16px] bg-white border border-[#E6E2D8] p-6 space-y-4 min-h-[420px]">
            <div className="h-6 w-56 rounded bg-[#F3F0E8] animate-pulse" />
            <div className="h-4 w-full max-w-md rounded bg-[#F3F0E8] animate-pulse" />
            <div className="h-48 rounded-xl bg-[#F3F0E8]/70 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const handleDirectUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorBanner(null);
    try {
      const addedIds: string[] = [];
      for (const file of Array.from(files)) {
        const res = await api.documents.uploadFile(file);
        if (res.job?.id) {
          await api.jobs.pollUntilComplete(res.job.id, 700, 40).catch(() => {});
        }
        if (res.document?.id) addedIds.push(res.document.id);
      }
      await Promise.all([refreshDocuments(), refreshQuotas()]);
      if (addedIds.length > 0) {
        setSelectedDocIds((prev) => Array.from(new Set([...prev, ...addedIds])));
      }
    } catch (err) {
      setErrorBanner({
        message: err instanceof Error ? err.message : 'Upload failed.',
        upgradePrompt: err instanceof ApiError && Boolean(err.quotaInfo?.upgradePrompt),
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FAF9F5]">
      <div className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5">
        {(guestBlockedSelection || errorBanner) && (
          <div className="bg-white border border-[#FF5A45]/35 rounded-[22px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs">
            <div className="flex items-start gap-2.5 text-xs">
              <ShieldAlert className="w-4 h-4 text-[#FF5A45] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[#1B1B1B]">
                  {errorBanner?.message ||
                    `Guest sessions allow up to ${maxDocsAllowed} documents per summary (${selectedDocIds.length} selected).`}
                </div>
                {(guestBlockedSelection || errorBanner?.upgradePrompt) && (
                  <div className="text-[#5C5B56]">
                    Link your email to synthesize up to 100 documents together and unlock 30 daily summaries.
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
                  className="px-3.5 py-1.5 rounded-xl bg-[#FF5A45] text-white text-xs font-semibold"
                >
                  {upgradeLoading ? 'Linking...' : 'Upgrade Free'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Two-Column Editorial Split matching Html -> Body-4.png */}
        <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start">
          {/* LEFT RAIL: Document Intake + 2x2 Summary Mode + Output Length + Indian-First Language + Coral CTA */}
          <aside className="rounded-[24px] bg-white border border-[#E6E4DF] p-5 space-y-5 shadow-2xs">
            {/* 1. Document Intake */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-heading font-bold text-[#1B1B1B]">
                  <Paperclip className="w-3.5 h-3.5 text-[#5C5B56]" />
                  <span>Document Intake</span>
                </div>
                <span className="text-[11px] font-mono text-[#7A7870] tabular-nums">
                  {selectedDocIds.length}/{maxDocsAllowed} max
                </span>
              </div>

              <label className="block rounded-2xl border border-dashed border-[#D6D3CB] bg-[#FAF9F5]/80 hover:border-[#FF5A45] p-4 text-center cursor-pointer transition-colors">
                <UploadCloud className="w-5 h-5 text-[#7A7870] mx-auto mb-1" />
                <div className="text-xs font-semibold text-[#1B1B1B]">
                  {uploading ? 'Uploading & indexing...' : 'Drop PDF, DOCX or browse'}
                </div>
                <div className="text-[11px] text-[#57534E] mt-0.5">Up to 50 MB &middot; Auto-OCR enabled</div>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => handleDirectUpload(e.target.files)}
                />
              </label>

              {/* Selected document chips */}
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {selectedDocIds.map((id) => {
                  const doc = documents.find((d) => d.id === id);
                  if (!doc) return null;
                  return (
                    <div
                      key={doc.id}
                      className="px-3 py-2 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center shrink-0">
                          <FileText className="w-3 h-3" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1B1B1B] truncate max-w-[180px]">{doc.title}</div>
                          <div className="text-[10px] text-[#7A7870] font-mono">
                            {doc.currentVersion?.pageCount || 1} pages
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleDocSelection(doc.id)}
                        aria-label={`Remove ${doc.title}`}
                        className="p-1 text-[#7A7870] hover:text-[#C63623]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowDocPicker((prev) => !prev)}
                className="w-full py-2 px-3 rounded-xl bg-[#FAF9F5] hover:bg-[#F0EFEB] border border-[#E6E4DF] text-[11px] font-semibold text-[#1B1B1B] flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>{showDocPicker ? 'Hide Document Library' : 'Select from My Documents'}</span>
              </button>

              {showDocPicker && (
                <div className="p-2 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] max-h-36 overflow-y-auto space-y-1">
                  {documents.length === 0 ? (
                    <div className="text-[11px] text-[#7A7870] text-center py-2">No uploaded files yet.</div>
                  ) : (
                    documents.map((doc) => {
                      const checked = selectedDocIds.includes(doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => toggleDocSelection(doc.id)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 ${
                            checked ? 'bg-[#1B1B1B] text-white font-semibold' : 'hover:bg-white text-[#1B1B1B]'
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
            </div>

            {/* 2. Summary Mode Stacked Option Cards (Zero Truncation) */}
            <div className="space-y-2 pt-2 border-t border-[#ECEAE2]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-heading font-bold text-[#141413]">Summary Mode</span>
                <span className="text-[11px] text-[#57534E]">4 Styles</span>
              </div>
              <div className="space-y-1.5">
                {STYLE_OPTIONS.map((opt) => {
                  const active = style === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStyle(opt.id)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${
                        active
                          ? 'bg-[#141413] text-white border-[#141413]'
                          : 'bg-[#FBF9F5] border-[#E6E2D8] text-[#141413] hover:border-[#141413]/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-snug whitespace-normal">{opt.title}</div>
                        <div className={`text-[11px] leading-snug mt-0.5 ${active ? 'text-white/75' : 'text-[#57534E]'}`}>
                          {opt.desc}
                        </div>
                      </div>
                      {active && <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Output Length */}
            <div className="space-y-2">
              <div className="text-xs font-heading font-bold text-[#1B1B1B]">Output Length</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F0EFEB] border border-[#E6E4DF]">
                {LENGTH_OPTIONS.map((len) => (
                  <button
                    key={len.id}
                    type="button"
                    onClick={() => setLengthPreset(len.id)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      lengthPreset === len.id
                        ? 'bg-white text-[#1B1B1B] shadow-2xs'
                        : 'text-[#5C5B56] hover:text-[#1B1B1B]'
                    }`}
                  >
                    {len.label === 'Comprehensive' ? 'Deep' : len.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Target Language (Indian Languages Quick-Select First) */}
            <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-heading font-bold text-[#1B1B1B]">
                  <Languages className="w-3.5 h-3.5 text-[#5C5B56]" />
                  <span>Target Language</span>
                </span>
                <span className="text-[10px] font-mono text-[#7A7870]">{outputLanguage.toUpperCase()}</span>
              </div>

              <select
                aria-label="Summary output language"
                value={outputLanguage}
                onChange={(e) => setOutputLanguage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E4DF] bg-white text-xs font-semibold text-[#1B1B1B]"
              >
                {DEFAULT_OUTPUT_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} ({l.nativeName})
                  </option>
                ))}
              </select>

              <div>
                <div className="text-[10px] font-medium text-[#7A7870] mb-1.5">Quick Select:</div>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_OUTPUT_LANGUAGES.slice(0, 6).map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => setOutputLanguage(l.code)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        outputLanguage === l.code
                          ? 'bg-[#1B1B1B] text-white'
                          : 'bg-white border border-[#E6E4DF] text-[#5C5B56] hover:text-[#1B1B1B]'
                      }`}
                    >
                      {l.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 5. Primary CTA + Helper + Recent Runs */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleGenerateSummary}
                disabled={isStarting || isPolling || selectedDocIds.length === 0}
                className="w-full py-3 px-4 rounded-xl bg-[#C93B26] hover:bg-[#A92E1C] disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {isStarting || isPolling ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Zap className="w-4 h-4 fill-current" />
                )}
                <span>{isPolling ? `Synthesizing (${jobStage || 'processing'})...` : 'Generate Summary'}</span>
              </button>
              {selectedDocIds.length === 0 && (
                <p className="text-[11px] text-[#525049] text-center">
                  Upload or pick at least 1 document above to generate a summary.
                </p>
              )}

              {isPolling && activeJobId && (
                <button
                  type="button"
                  onClick={handleCancelJob}
                  className="w-full py-2 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs font-semibold text-[#C63623] flex items-center justify-center gap-1.5"
                >
                  <Square className="w-3 h-3" />
                  <span>Cancel Running Job</span>
                </button>
              )}

              {recentSummaries.length > 0 && (
                <select
                  aria-label="Recent summary runs"
                  value={activeSummary?.id || ''}
                  onChange={(e) => e.target.value && loadSummaryDetails(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs text-[#1B1B1B]"
                >
                  <option value="">Load previous run ({recentSummaries.length})</option>
                  {recentSummaries.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.style} &middot; {s.outputLanguage.toUpperCase()} &middot; {s.status}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </aside>

          {/* RIGHT EDITORIAL PAPER OUTPUT CANVAS matching Html -> Body-4.png */}
          <section className="rounded-[24px] bg-white border border-[#E6E4DF] p-5 sm:p-8 shadow-2xs min-w-0 space-y-6">
            {/* Paper Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECEAE2]">
              <div className="inline-flex items-center gap-1 bg-[#F0EFEB] p-1 rounded-xl border border-[#E6E4DF] max-w-full overflow-x-auto">
                {[
                  { id: 'structured' as const, label: 'Structured Summary' },
                  { id: 'citations' as const, label: 'Verified Citations' },
                  { id: 'risks' as const, label: 'Risks & Actions' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCanvasTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      canvasTab === tab.id ? 'bg-white text-[#1B1B1B] shadow-2xs' : 'text-[#5C5B56] hover:text-[#1B1B1B]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onTranslateHandoff && activeSummary?.status === 'completed' && (
                  <button
                    type="button"
                    onClick={() => onTranslateHandoff(activeSummary, selectedDocIds)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#FCEEED] hover:bg-[#F9D8D4] border border-[#C93B26]/25 text-[#A92E1C] text-xs font-semibold transition-colors"
                  >
                    Translate This Summary &rarr;
                  </button>
                )}

                {activeSummary?.status === 'completed' && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="px-3 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] inline-flex items-center gap-1"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-[#1F7A54]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                    {(['md', 'txt', 'json'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => handleExport(fmt)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] hover:border-[#1B1B1B] text-xs font-semibold text-[#1B1B1B] inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>{fmt.toUpperCase()}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>

            {activeSummary?.status === 'failed' && !isPolling ? (
              <div className="p-4 rounded-2xl bg-[#FFF0ED] border border-[#FF5A45]/35 flex items-center justify-between text-xs text-[#C63623]">
                <div className="flex items-center gap-2">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{activeSummary.summaryPayload?.error || 'Summarization job failed.'}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateSummary}
                  className="px-3 py-1.5 rounded-xl bg-[#FF5A45] text-white font-semibold"
                >
                  Retry
                </button>
              </div>
            ) : payload && activeSummary?.status === 'completed' ? (
              <div className="space-y-6">
                {/* Metadata Strip */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#5C5B56]">
                  <span>{payload.documentCount} document(s) synthesized</span>
                  <span>&middot;</span>
                  <span>{activeSummary.citations.length} verified citations</span>
                  <span>&middot;</span>
                  <span>Target: {activeSummary.outputLanguage.toUpperCase()}</span>
                </div>

                {/* Editorial Paper Headline */}
                <h2 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-[#1B1B1B] capitalize">
                  {activeSummary.style.replace(/_/g, ' ')} Synthesis
                </h2>

                {canvasTab === 'structured' && (
                  <>
                    {/* 1. Executive Overview */}
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-heading font-bold text-[#1B1B1B] flex items-center gap-2">
                        <span className="w-1.5 h-4 rounded-full bg-[#FF5A45]" />
                        <span>1. Executive Overview</span>
                      </h3>
                      <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-sm leading-relaxed text-[#1B1B1B]">
                        {payload.overview}
                      </div>
                    </div>

                    {/* 2. Core Key Findings */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-heading font-bold text-[#1B1B1B] flex items-center gap-2">
                          <span className="w-1.5 h-4 rounded-full bg-[#1B1B1B]" />
                          <span>2. Core Key Findings</span>
                        </h3>
                        <span className="text-[11px] text-[#7A7870]">Verified page provenance</span>
                      </div>

                      <div className="space-y-2.5">
                        {(payload.keyFindings || []).map((f, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-2xl bg-white border border-[#E6E4DF] flex items-start gap-3.5 text-xs"
                          >
                            <span className="w-6 h-6 rounded-full bg-[#F0EFEB] text-[#5C5B56] font-mono font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <div className="space-y-2 flex-1">
                              <div className="text-[13px] text-[#1B1B1B] leading-relaxed">{f.point}</div>
                              {f.citations?.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {f.citations.map((cIdx) => {
                                    const cit = citationMap.get(cIdx);
                                    return (
                                      <span
                                        key={cIdx}
                                        className="px-2 py-0.5 rounded-md bg-[#F6F5F0] border border-[#E6E4DF] text-[#1B1B1B] font-mono text-[10px]"
                                      >
                                        p. {cit?.page ?? cIdx} &#8599; {cit?.documentTitle ? `(${cit.documentTitle})` : ''}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 3. Extracted Benchmarks / Metrics */}
                    {(payload.keyMetricsAndDates || []).length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-sm font-heading font-bold text-[#1B1B1B] flex items-center gap-2">
                          <span className="w-1.5 h-4 rounded-full bg-[#D97706]" />
                          <span>3. Extracted Metrics &amp; Dates</span>
                        </h3>
                        <div className="overflow-x-auto rounded-2xl border border-[#E6E4DF]">
                          <table className="w-full text-xs border-collapse min-w-[480px]">
                            <thead>
                              <tr className="bg-[#FAF9F5] border-b border-[#E6E4DF] text-left text-[11px] uppercase tracking-wider text-[#5C5B56]">
                                <th className="py-2.5 px-4 font-semibold">Metric Dimension</th>
                                <th className="py-2.5 px-4 font-semibold">Measured Value</th>
                                <th className="py-2.5 px-4 font-semibold">Citation</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#ECEAE2]">
                              {payload.keyMetricsAndDates.map((m, i) => (
                                <tr key={i} className="hover:bg-[#FAF9F5]/60">
                                  <td className="py-2.5 px-4 font-semibold text-[#1B1B1B]">{m.label}</td>
                                  <td className="py-2.5 px-4 font-mono text-[#C63623] font-semibold">{m.value}</td>
                                  <td className="py-2.5 px-4 font-mono text-[#5C5B56]">
                                    {m.citation ? `[${m.citation}]` : '-'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {canvasTab === 'citations' && (
                  <div className="space-y-2.5">
                    {activeSummary.citations.map((cit) => (
                      <div key={cit.index} className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-xs space-y-1">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold text-[#C63623]">[{cit.index}] {cit.documentTitle}</span>
                          <span className="text-[#5C5B56]">Page {cit.page}</span>
                        </div>
                        <p className="text-[#1B1B1B] leading-relaxed">{cit.excerpt}</p>
                      </div>
                    ))}
                  </div>
                )}

                {canvasTab === 'risks' && (
                  <div className="space-y-3">
                    {(payload.risksOrActions || []).length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#7A7870]">
                        No specific risk flags or action items detected for this run.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {payload.risksOrActions.map((r, i) => (
                          <div key={i} className="p-3.5 rounded-2xl bg-[#FFF7ED] border border-[#FDBA74]/50 text-xs space-y-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-[#D97706]">
                              {r.type}
                            </span>
                            <div className="text-[#1B1B1B] leading-relaxed">{r.item}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {(payload.limitations || []).length > 0 && (
                      <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-xs text-[#5C5B56] flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-[#FF5A45] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-semibold text-[#1B1B1B]">Scope &amp; Limitations</div>
                          {payload.limitations.map((l, i) => (
                            <div key={i}>&bull; {l}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-16 text-center space-y-3 max-w-md mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-heading font-bold text-[#1B1B1B]">
                  Configure intake &amp; synthesis mode
                </h3>
                <p className="text-xs text-[#5C5B56] leading-relaxed">
                  Select or drop one or more documents on the left rail, pick a summary style and target language, and generate a citation-grounded executive synthesis here.
                </p>
                {documents.length === 0 && (
                  <button
                    type="button"
                    onClick={() => refreshDocuments()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh Workspace Files</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
