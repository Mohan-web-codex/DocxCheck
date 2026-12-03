'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Languages,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import {
  api,
  ApiError,
  LanguageOption,
  TranslationJob,
  TranslationSegment,
} from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const DEFAULT_LANGUAGES: LanguageOption[] = [
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', group: 'indian' },
  { code: 'en', name: 'English', nativeName: 'English', group: 'indian' },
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

type ViewMode = 'side_by_side' | 'translated_only' | 'bilingual_preview';

export interface TranslateClientProps {
  initialDocId?: string;
  initialTargetLang?: string;
}

export const TranslateClient: React.FC<TranslateClientProps> = ({
  initialDocId,
  initialTargetLang,
}) => {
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

  const [languages, setLanguages] = useState<LanguageOption[]>(DEFAULT_LANGUAGES);
  const [selectedDocId, setSelectedDocId] = useState<string>(initialDocId || '');
  const [sourceLang, setSourceLang] = useState<string>('auto');
  const [targetLang, setTargetLang] = useState<string>(initialTargetLang || 'ta');
  const [scope, setScope] = useState<'full' | 'pages' | 'section'>('full');
  const [pagesInput, setPagesInput] = useState<string>('1');
  const [sectionInput, setSectionInput] = useState<string>('');

  const [glossaryRules, setGlossaryRules] = useState<Array<{ source: string; target: string }>>([]);
  const [newGlossarySrc, setNewGlossarySrc] = useState<string>('');
  const [newGlossaryTgt, setNewGlossaryTgt] = useState<string>('');

  const [recentTranslations, setRecentTranslations] = useState<TranslationJob[]>([]);
  const [activeTranslation, setActiveTranslation] = useState<TranslationJob | null>(null);
  const [segments, setSegments] = useState<TranslationSegment[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('side_by_side');

  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>('');
  const [savingSegId, setSavingSegId] = useState<string | null>(null);

  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStage, setJobStage] = useState<string>('');
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isPolling, setIsPolling] = useState<boolean>(false);

  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    upgradePrompt?: boolean;
  } | null>(null);
  const [upgradeEmail, setUpgradeEmail] = useState<string>('');
  const [upgradeLoading, setUpgradeLoading] = useState<boolean>(false);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);

  const pollAbortRef = useRef<boolean>(false);
  const isGuest = user?.isAnonymous ?? quotas?.isAnonymous ?? true;

  useEffect(() => {
    if (documents.length > 0 && !selectedDocId) {
      setSelectedDocId(documents[0].id);
    }
  }, [documents, selectedDocId]);

  const loadMetadata = useCallback(async () => {
    if (authStatus !== 'ready') return;
    try {
      const [langs, listRes] = await Promise.all([
        api.translations.getLanguages().catch(() => DEFAULT_LANGUAGES),
        api.translations.list(15, 0).catch(() => ({ translations: [], total: 0 })),
      ]);
      if (langs.length > 0) setLanguages(langs);
      setRecentTranslations(listRes.translations || []);
    } catch {
      // Non-fatal
    }
  }, [authStatus]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    return () => {
      pollAbortRef.current = true;
    };
  }, []);

  const loadTranslationDetails = useCallback(async (translationId: string) => {
    const res = await api.translations.get(translationId);
    setActiveTranslation(res.translation);
    setSegments(res.segments || []);
    return res.translation;
  }, []);

  const handleAddGlossaryRule = () => {
    if (!newGlossarySrc.trim() || !newGlossaryTgt.trim()) return;
    setGlossaryRules((prev) => [
      ...prev,
      { source: newGlossarySrc.trim(), target: newGlossaryTgt.trim() },
    ]);
    setNewGlossarySrc('');
    setNewGlossaryTgt('');
  };

  const pollTranslationJob = async (translationId: string, jobId: string) => {
    pollAbortRef.current = false;
    setIsPolling(true);
    let triggered = false;

    try {
      for (let i = 0; i < 60; i++) {
        if (pollAbortRef.current) return;

        const job = await api.jobs.get(jobId);
        setJobStage(job.stage || job.status);

        if (job.status === 'succeeded' || job.status === 'completed') {
          await loadTranslationDetails(translationId);
          await Promise.all([loadMetadata(), refreshQuotas()]);
          return;
        }

        if (job.status === 'failed' || job.status === 'cancelled') {
          const t = await loadTranslationDetails(translationId);
          setActiveTranslation(t);
          setErrorBanner({
            message:
              job.status === 'cancelled'
                ? 'Translation job was cancelled.'
                : job.errorMessage || 'Translation job failed.',
          });
          return;
        }

        if (i === 1 && !triggered && job.status === 'queued') {
          triggered = true;
          fetch('/api/v1/dev/trigger-worker', { method: 'POST' }).catch(() => {});
        }

        await new Promise((r) => setTimeout(r, 900));
      }
      setErrorBanner({ message: 'Translation polling timed out.' });
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Polling failed.' });
    } finally {
      setIsPolling(false);
    }
  };

  const handleTranslate = async () => {
    setErrorBanner(null);
    if (!selectedDocId) {
      setErrorBanner({ message: 'Select a document to translate.' });
      return;
    }

    const glossaryMap: Record<string, string> = {};
    glossaryRules.forEach((r) => {
      glossaryMap[r.source] = r.target;
    });

    let scopeSpec: Record<string, unknown> = {};
    if (scope === 'pages') {
      const parsedPages = pagesInput
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n > 0);
      scopeSpec = { pages: parsedPages.length > 0 ? parsedPages : [1] };
    } else if (scope === 'section') {
      scopeSpec = { sectionHeading: sectionInput.trim() };
    }

    setIsStarting(true);
    try {
      const res = await api.translations.create({
        documentId: selectedDocId,
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
        scope,
        scopeSpec,
        glossary: glossaryMap,
      });

      setActiveJobId(res.jobId);
      setJobStage('queued');
      setSegments([]);
      await loadTranslationDetails(res.translationId);
      await refreshQuotas();
      await pollTranslationJob(res.translationId, res.jobId);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorBanner({
          message: err.message,
          upgradePrompt: Boolean(err.quotaInfo?.upgradePrompt),
        });
      } else {
        setErrorBanner({
          message: err instanceof Error ? err.message : 'Failed to enqueue translation.',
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
      if (activeTranslation) {
        await loadTranslationDetails(activeTranslation.id);
      }
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Unable to cancel translation job.' });
    }
  };

  const handleSaveSegment = async (seg: TranslationSegment, reviewed: boolean = true) => {
    if (!activeTranslation) return;
    setSavingSegId(seg.id);
    try {
      const updated = await api.translations.updateSegment(activeTranslation.id, seg.id, {
        translatedText: editingSegId === seg.id ? editingText : seg.translatedText,
        reviewed,
      });
      setSegments((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingSegId(null);
      await loadTranslationDetails(activeTranslation.id);
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Failed to save segment edit.' });
    } finally {
      setSavingSegId(null);
    }
  };

  const handleExport = async (fmt: 'md' | 'json' | 'txt' | 'bilingual-html') => {
    if (!activeTranslation) return;
    setExportingFmt(fmt);
    try {
      const content = await api.translations.exportReport(activeTranslation.id, fmt);
      const ext = fmt === 'bilingual-html' ? 'bilingual.html' : fmt;
      const mime = fmt === 'bilingual-html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `docxcheck-translation-${activeTranslation.targetLanguage}-${activeTranslation.id.slice(0, 8)}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner({ message: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExportingFmt(null);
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

  const indianLangs = useMemo(() => languages.filter((l) => l.group === 'indian'), [languages]);
  const globalLangs = useMemo(() => languages.filter((l) => l.group !== 'indian'), [languages]);

  if (authStatus === 'loading' || (documentsLoading && documents.length === 0)) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 bg-canvas">
        <div className="flex flex-col items-center gap-3 text-text-muted text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span>Loading translation engine &amp; workspace documents...</span>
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
            <Languages className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-heading font-bold text-text-main tracking-tight">
              Structure-Preserving Translation Intelligence
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-mint/30 text-text-main font-medium border border-mint flex items-center gap-1">
              <Lock className="w-3 h-3" />
              Original Immutable
            </span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-surface-subtle text-text-main font-medium border border-border-default tabular-nums">
              {quotas?.remaining?.translations ?? (isGuest ? 1 : 20)}/{quotas?.policy?.maxTranslationsPerDay ?? (isGuest ? 1 : 20)} jobs left today
            </span>
          </div>
          <p className="text-xs text-text-muted mt-0.5">
            Priority Tamil, English, Hindi, Telugu, Malayalam &amp; Kannada support with glossary lock and numeric checks.
          </p>
        </div>

        {/* View Switcher */}
        <div className="flex items-center gap-1.5 bg-surface-subtle p-1 rounded-xl border border-border-subtle text-xs">
          {([
            { id: 'side_by_side', label: 'Side-by-Side' },
            { id: 'translated_only', label: 'Translated Only' },
            { id: 'bilingual_preview', label: 'Bilingual Preview' },
          ] as const).map((vm) => (
            <button
              key={vm.id}
              type="button"
              onClick={() => setViewMode(vm.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                viewMode === vm.id ? 'bg-ink text-ivory' : 'text-text-muted hover:text-text-main'
              }`}
            >
              {vm.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Mandatory Disclaimer */}
        <div className="p-3.5 bg-surface-subtle border border-border-default rounded-[22px] flex items-start gap-2.5 text-xs text-text-main">
          <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong className="font-semibold">Translation Review Notice:</strong> Machine-assisted translation for review &mdash; not a certified legal or official translation; complex layout formatting is approximate.
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="bg-surface border border-border-default rounded-[22px] p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-heading font-bold text-text-main">Upload a document to translate</h2>
              <p className="text-xs text-text-muted">
                No documents found in this workspace yet. Upload PDF, DOCX, TXT, or CSV files in the Library to run structure-preserving translations.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <Link
                href="/workspace/library"
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover"
              >
                Upload in Document Library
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
            {errorBanner && (
              <div className="bg-surface border border-primary/40 rounded-[22px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-2.5 text-xs">
                  <ShieldAlert className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold text-text-main">{errorBanner.message}</div>
                    {errorBanner.upgradePrompt && (
                      <div className="text-text-muted">
                        Link your email below to unlock 20 daily translations while keeping all workspace documents.
                      </div>
                    )}
                  </div>
                </div>
                {errorBanner.upgradePrompt && isGuest && (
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

            {/* Configuration Panel */}
            <div className="bg-surface border border-border-default rounded-[22px] p-5 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                {/* Document Select */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-text-main block">Workspace Document</label>
                  <select
                    value={selectedDocId}
                    onChange={(e) => setSelectedDocId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border-default bg-canvas text-text-main"
                  >
                    {documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({d.currentVersion?.pageCount || 1}p)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Source Language */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-text-main block">Source Language</label>
                  <select
                    value={sourceLang}
                    onChange={(e) => setSourceLang(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border-default bg-canvas text-text-main"
                  >
                    <option value="auto">Auto-Detect (Recommended)</option>
                    <optgroup label="Indian Priority Languages">
                      {indianLangs.map((l) => (
                        <option key={`src_${l.code}`} value={l.code}>
                          {l.name} ({l.nativeName})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Global Languages">
                      {globalLangs.map((l) => (
                        <option key={`src_${l.code}`} value={l.code}>
                          {l.name} ({l.nativeName})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {/* Target Language */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-text-main block">Target Language</label>
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border-default bg-canvas text-text-main"
                  >
                    <optgroup label="Indian Priority Languages">
                      {indianLangs.map((l) => (
                        <option key={`tgt_${l.code}`} value={l.code}>
                          {l.name} ({l.nativeName})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Global Languages">
                      {globalLangs.map((l) => (
                        <option key={`tgt_${l.code}`} value={l.code}>
                          {l.name} ({l.nativeName})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {/* Scope */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-text-main block">Translation Scope</label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as 'full' | 'pages' | 'section')}
                    className="w-full px-3 py-2 rounded-xl border border-border-default bg-canvas text-text-main"
                  >
                    <option value="full">Full Document</option>
                    <option value="pages">Selected Pages</option>
                    <option value="section">Selected Section</option>
                  </select>
                </div>
              </div>

              {scope === 'pages' && (
                <div className="flex items-center gap-3 text-xs">
                  <label className="font-semibold text-text-main">Pages (comma-separated):</label>
                  <input
                    type="text"
                    value={pagesInput}
                    onChange={(e) => setPagesInput(e.target.value)}
                    placeholder="1, 2"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-canvas text-text-main w-44"
                  />
                </div>
              )}

              {scope === 'section' && (
                <div className="flex items-center gap-3 text-xs">
                  <label className="font-semibold text-text-main">Section Heading Filter:</label>
                  <input
                    type="text"
                    value={sectionInput}
                    onChange={(e) => setSectionInput(e.target.value)}
                    placeholder="e.g. Payment Terms"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-canvas text-text-main w-64"
                  />
                </div>
              )}

              {/* Glossary Key-Value Editor */}
              <div className="p-4 rounded-xl bg-canvas border border-border-subtle space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-text-main">
                    <BookOpen className="w-4 h-4 text-primary" />
                    <span>Terminology Glossary Lock ({glossaryRules.length} rules)</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newGlossarySrc}
                    onChange={(e) => setNewGlossarySrc(e.target.value)}
                    placeholder="Source term"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-surface text-text-main w-44"
                  />
                  <ArrowRightLeft className="w-3.5 h-3.5 text-text-muted" />
                  <input
                    type="text"
                    value={newGlossaryTgt}
                    onChange={(e) => setNewGlossaryTgt(e.target.value)}
                    placeholder="Target translation"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-surface text-text-main w-44"
                  />
                  <button
                    type="button"
                    onClick={handleAddGlossaryRule}
                    className="px-3 py-1.5 rounded-lg bg-surface-subtle border border-border-default font-semibold text-text-main hover:border-primary flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Rule
                  </button>
                </div>
                {glossaryRules.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {glossaryRules.map((rule, idx) => (
                      <div
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-surface border border-border-default flex items-center gap-2 font-mono"
                      >
                        <span className="text-text-muted">{rule.source}</span>
                        <span className="font-semibold text-text-main">&rarr; {rule.target}</span>
                        <button
                          type="button"
                          onClick={() => setGlossaryRules((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-text-muted hover:text-danger"
                          aria-label={`Remove glossary term ${rule.source}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Action Bar */}
              <div className="pt-2 border-t border-[#ECE9E0] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleTranslate}
                    disabled={isStarting || isPolling || !selectedDocId}
                    className="px-4 py-2 rounded-xl bg-[#C93B26] text-white text-xs font-semibold hover:bg-[#A92E1C] disabled:opacity-45 flex items-center gap-2 transition-colors"
                  >
                    {isStarting || isPolling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Languages className="w-3.5 h-3.5" />
                    )}
                    <span>{isPolling ? `Translating (${jobStage || 'processing'})` : 'Translate Document'}</span>
                  </button>
                  {!selectedDocId && (
                    <span className="text-[11px] text-[#525049]">
                      Select or upload a source document above to enable translation.
                    </span>
                  )}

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

                  {(activeTranslation?.status === 'failed' || activeTranslation?.status === 'cancelled') && !isPolling && (
                    <button
                      type="button"
                      onClick={handleTranslate}
                      className="px-3 py-2 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {recentTranslations.length > 0 && (
                    <select
                      aria-label="Recent translation jobs"
                      value={activeTranslation?.id || ''}
                      onChange={(e) => e.target.value && loadTranslationDetails(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-canvas border border-border-default text-xs text-text-main"
                    >
                      <option value="">Recent translations ({recentTranslations.length})</option>
                      {recentTranslations.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.sourceLanguage} &rarr; {t.targetLanguage} • {t.status} • {new Date(t.createdAt).toLocaleTimeString()}
                        </option>
                      ))}
                    </select>
                  )}

                  {activeTranslation?.status === 'completed' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['md', 'json', 'txt', 'bilingual-html'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          disabled={exportingFmt !== null}
                          onClick={() => handleExport(fmt)}
                          className="px-2.5 py-1.5 rounded-xl bg-surface-subtle border border-border-default text-xs font-semibold text-text-main hover:border-primary flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>{fmt === 'bilingual-html' ? 'Bilingual HTML' : fmt.toUpperCase()}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Quality Telemetry Strip */}
            {activeTranslation?.qualitySummary && activeTranslation.status === 'completed' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-surface border border-border-default rounded-[22px] p-4">
                  <div className="text-[11px] font-semibold uppercase text-text-muted">Detected Pair</div>
                  <div className="text-lg font-heading font-bold text-text-main uppercase">
                    {activeTranslation.sourceLanguage} &rarr; {activeTranslation.targetLanguage}
                  </div>
                </div>
                <div className="bg-surface border border-border-default rounded-[22px] p-4">
                  <div className="text-[11px] font-semibold uppercase text-text-muted">Aligned Segments</div>
                  <div className="text-lg font-heading font-bold text-text-main tabular-nums">
                    {activeTranslation.qualitySummary.totalSegments}
                  </div>
                </div>
                <div className="bg-surface border border-border-default rounded-[22px] p-4">
                  <div className="text-[11px] font-semibold uppercase text-text-muted">Avg Confidence</div>
                  <div className="text-lg font-heading font-bold text-success tabular-nums">
                    {(activeTranslation.qualitySummary.avgConfidence * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="bg-surface border border-border-default rounded-[22px] p-4">
                  <div className="text-[11px] font-semibold uppercase text-text-muted">Numeric Flags</div>
                  <div className={`text-lg font-heading font-bold tabular-nums ${
                    activeTranslation.qualitySummary.numericMismatchCount > 0 ? 'text-[#D97706]' : 'text-success'
                  }`}>
                    {activeTranslation.qualitySummary.numericMismatchCount}
                  </div>
                </div>
              </div>
            )}

            {/* Segments Workspace */}
            {activeTranslation?.status === 'completed' && (
              <div className="bg-surface border border-border-default rounded-[22px] overflow-hidden">
                <div className="px-5 py-3.5 bg-surface-subtle border-b border-border-subtle flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-text-main">
                    <FileText className="w-4 h-4 text-primary" />
                    <span>
                      {activeTranslation.documentTitle || 'Document'} ({segments.length} segments)
                    </span>
                  </div>
                  <span className="text-[11px] text-text-muted">
                    Reviewed {segments.filter((s) => s.reviewed).length}/{segments.length}
                  </span>
                </div>

                {viewMode === 'bilingual_preview' ? (
                  <div className="p-5 overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-surface-subtle text-left">
                          <th className="p-2.5 border border-border-default">Structure</th>
                          <th className="p-2.5 border border-border-default">Source ({activeTranslation.sourceLanguage})</th>
                          <th className="p-2.5 border border-border-default">Translated ({activeTranslation.targetLanguage})</th>
                        </tr>
                      </thead>
                      <tbody>
                        {segments.map((s) => (
                          <tr key={s.id} className="align-top">
                            <td className="p-2.5 border border-border-default font-mono text-[11px] text-text-muted whitespace-nowrap">
                              #{s.segmentIndex + 1} • {s.segmentType} • p.{s.pageNumber || 1}
                            </td>
                            <td className="p-2.5 border border-border-default font-serif">{s.sourceText}</td>
                            <td className="p-2.5 border border-border-default">{s.translatedText}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="divide-y divide-border-subtle">
                    {segments.map((seg) => {
                      const hasNumFlag = (seg.flags || []).includes('numeric_mismatch');
                      const isEditing = editingSegId === seg.id;
                      return (
                        <div
                          key={seg.id}
                          className={`p-4 grid gap-4 ${
                            viewMode === 'side_by_side' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                          }`}
                        >
                          {viewMode === 'side_by_side' && (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2 text-[10px] font-mono uppercase text-text-muted">
                                <span>#{seg.segmentIndex + 1}</span>
                                <span className="px-1.5 py-0.5 rounded bg-surface-subtle text-text-main">
                                  {seg.segmentType}
                                </span>
                                <span>Page {seg.pageNumber || 1}</span>
                              </div>
                              <div
                                className={`text-xs leading-relaxed text-text-main ${
                                  seg.segmentType === 'heading' ? 'font-heading font-bold text-sm' : 'font-serif'
                                }`}
                              >
                                {seg.sourceText}
                              </div>
                            </div>
                          )}

                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span className="px-2 py-0.5 rounded-full bg-surface-subtle border border-border-default font-mono text-text-main">
                                  {(seg.confidence * 100).toFixed(0)}% conf
                                </span>
                                {hasNumFlag && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-400 text-[#D97706] font-semibold flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" />
                                    numeric_mismatch
                                  </span>
                                )}
                                {seg.reviewed && (
                                  <span className="px-2 py-0.5 rounded-full bg-success/10 text-success font-semibold flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Reviewed
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                {isEditing ? (
                                  <button
                                    type="button"
                                    disabled={savingSegId === seg.id}
                                    onClick={() => handleSaveSegment(seg, true)}
                                    className="px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-semibold flex items-center gap-1"
                                  >
                                    <Check className="w-3 h-3" />
                                    Save &amp; Approve
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSegId(seg.id);
                                        setEditingText(seg.translatedText);
                                      }}
                                      className="px-2 py-1 rounded-lg bg-surface-subtle border border-border-default text-[11px] text-text-main hover:border-primary flex items-center gap-1"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      Edit
                                    </button>
                                    {!seg.reviewed && (
                                      <button
                                        type="button"
                                        disabled={savingSegId === seg.id}
                                        onClick={() => handleSaveSegment(seg, true)}
                                        className="px-2 py-1 rounded-lg bg-mint/30 border border-mint text-[11px] font-semibold text-text-main"
                                      >
                                        Approve
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {isEditing ? (
                              <textarea
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                rows={3}
                                className="w-full p-2.5 rounded-xl border border-primary bg-canvas text-xs text-text-main"
                              />
                            ) : (
                              <div
                                className={`text-xs leading-relaxed text-text-main ${
                                  seg.segmentType === 'heading' ? 'font-heading font-bold text-sm' : ''
                                }`}
                              >
                                {seg.translatedText}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTranslation?.status === 'failed' && !isPolling && (
              <div className="bg-surface border border-danger/40 rounded-[22px] p-4 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-danger">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{activeTranslation.qualitySummary?.error || 'Translation job failed.'}</span>
                </div>
                <button
                  type="button"
                  onClick={handleTranslate}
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
