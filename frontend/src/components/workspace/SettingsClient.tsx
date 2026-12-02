'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  Globe,
  Languages,
  Loader2,
  Lock,
  Save,
  ScanText,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, ApiError, WorkspaceSettings } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const UI_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
];

const OCR_LANGUAGE_CHOICES = [
  { code: 'eng', label: 'English (eng)' },
  { code: 'tam', label: 'Tamil (tam)' },
  { code: 'hin', label: 'Hindi (hin)' },
  { code: 'tel', label: 'Telugu (tel)' },
  { code: 'mal', label: 'Malayalam (mal)' },
  { code: 'kan', label: 'Kannada (kan)' },
  { code: 'spa', label: 'Spanish (spa)' },
  { code: 'fra', label: 'French (fra)' },
];

export const SettingsClient: React.FC = () => {
  const {
    user,
    quotas,
    workspaceSettings,
    refreshSettings,
    refreshQuotas,
    refreshDocuments,
    linkAccount,
    openUpgradeModal,
    density,
    setDensity,
    setIsShortcutsModalOpen,
  } = useWorkspace();

  const [form, setForm] = useState<WorkspaceSettings | null>(workspaceSettings);
  const [loading, setLoading] = useState<boolean>(!workspaceSettings);
  const [saving, setSaving] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [purging, setPurging] = useState<boolean>(false);
  const [confirmPurge, setConfirmPurge] = useState<boolean>(false);

  const [upgradeEmail, setUpgradeEmail] = useState<string>('');
  const [upgrading, setUpgrading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.settings.get();
      setForm(res.settings);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Unable to load workspace settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (workspaceSettings && !form) {
      setForm(workspaceSettings);
    }
  }, [workspaceSettings, form]);

  const isGuest = user?.isAnonymous ?? quotas?.isAnonymous ?? true;

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await api.settings.update({
        ui_language: form.ui_language,
        default_ai_language: form.default_ai_language,
        default_translation_language: form.default_translation_language,
        auto_ocr_enabled: form.auto_ocr_enabled,
        ocr_languages: form.ocr_languages,
        flag_low_confidence_ocr: form.flag_low_confidence_ocr,
        ai_privacy_mode: form.ai_privacy_mode,
        reduced_motion: form.reduced_motion,
      });
      setForm(res.settings);
      await refreshSettings();
      setStatusMessage('Workspace preferences saved cleanly.');
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOcrLang = (code: string) => {
    if (!form) return;
    const current = form.ocr_languages || ['eng', 'tam'];
    const next = current.includes(code)
      ? current.filter((c) => c !== code)
      : [...current, code];
    setForm({
      ...form,
      ocr_languages: next.length > 0 ? next : ['eng'],
    });
  };

  const handleExportMyData = async () => {
    setExporting(true);
    setError(null);
    try {
      const data = await api.settings.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `docxcheck_workspace_export_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setStatusMessage('Workspace data & runs exported as JSON.');
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteGuestData = async () => {
    setPurging(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await api.settings.deleteGuestData();
      setConfirmPurge(false);
      await Promise.all([refreshDocuments(), refreshQuotas(), refreshSettings(), loadSettings()]);
      setStatusMessage(
        `Deleted ${res.deletedDocuments} document(s) and cleared ${res.deletedStorageObjects} storage artifact(s).`
      );
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Failed to purge guest workspace data.');
    } finally {
      setPurging(false);
    }
  };

  const handleUpgradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upgradeEmail.trim()) return;
    setUpgrading(true);
    setError(null);
    try {
      const ok = await linkAccount(upgradeEmail.trim());
      if (ok) {
        setUpgradeEmail('');
        setStatusMessage('Account linked! Higher quotas and indefinite retention are now active.');
        await loadSettings();
      }
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Unable to link account.');
    } finally {
      setUpgrading(false);
    }
  };

  const quotaBars = quotas
    ? [
        { label: 'Daily Uploads', used: quotas.usage.uploadsToday, max: quotas.policy.maxUploadsPerDay },
        { label: 'Ask Doc Chats', used: quotas.usage.chatsToday, max: quotas.policy.maxChatMessagesPerDay },
        { label: 'Comparisons', used: quotas.usage.comparisonsToday, max: quotas.policy.maxComparisonsPerDay },
        { label: 'Translations', used: quotas.usage.translationsToday ?? 0, max: quotas.policy.maxTranslationsPerDay ?? 1 },
        { label: 'Summaries', used: quotas.usage.summariesToday ?? 0, max: quotas.policy.maxSummariesPerDay ?? 2 },
        { label: 'Excel Analyses', used: quotas.usage.excelAnalyses ?? 0, max: quotas.policy.dailyExcelLimit ?? 2 },
        { label: 'File Conversions', used: quotas.usage.conversions ?? 0, max: quotas.policy.dailyConversionLimit ?? 3 },
        { label: 'Evidence Reports', used: quotas.usage.reports ?? 0, max: quotas.policy.dailyReportLimit ?? 3 },
      ]
    : [];

  return (
    <div className="p-6 max-w-5xl mx-auto w-full space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#FF5A45]" />
            <h1 className="text-2xl font-bold tracking-tight text-[#1B1B1B] font-display">
              Workspace Settings &amp; Privacy
            </h1>
          </div>
          <p className="text-xs text-[#1B1B1B]/65 mt-0.5">
            Configure Default Backend Auto-OCR, language defaults, AI privacy mode, accessibility, and account tier.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving || loading || !form}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold shadow-sm disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>Save Preferences</span>
        </button>
      </div>

      {/* Banners */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FF5A45]/10 border border-[#FF5A45]/30 flex items-center justify-between text-xs text-[#FF5A45]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="underline">Dismiss</button>
        </div>
      )}

      {statusMessage && (
        <div className="p-4 rounded-2xl bg-[#85CDAE]/20 border border-[#85CDAE]/50 flex items-center justify-between text-xs text-[#1B1B1B]">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#85CDAE] shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="underline">Dismiss</button>
        </div>
      )}

      {/* Guest-to-Account Upgrade Banner */}
      {isGuest ? (
        <div className="p-6 rounded-[24px] bg-[#FFF8F5] border border-[#FF5A45]/25 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FFE9E5] text-[#C63623] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold font-heading text-[#1B1B1B]">
                  Guest Mode Active &mdash; Session Expires in {quotas?.policy?.retentionHours ?? 24} Hours
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#FFE9E5] text-[#C63623] text-[10px] font-mono font-bold uppercase">
                  Ephemeral
                </span>
              </div>
              <p className="text-xs text-[#5C5B56] max-w-xl leading-relaxed">
                Link your email to keep your documents, preserve OCR extractions, sync across visits, and unlock higher daily limits. Strict workspace isolation · Private encrypted storage · 24-hour automated guest purge.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="px-4 py-2.5 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-colors"
            >
              Continue with Google / Modal
            </button>
            <form onSubmit={handleUpgradeSubmit} className="flex items-center gap-2">
              <input
                type="email"
                required
                value={upgradeEmail}
                onChange={(e) => setUpgradeEmail(e.target.value)}
                placeholder="you@company.com"
                className="px-3.5 py-2 rounded-full bg-white border border-[#E6E4DF] text-xs text-[#1B1B1B] placeholder:text-[#8E8C84] w-48"
              />
              <button
                type="submit"
                disabled={upgrading}
                className="px-4 py-2 rounded-full bg-[#FF5A45] hover:bg-[#E54D35] text-white text-xs font-semibold disabled:opacity-50"
              >
                {upgrading ? 'Linking...' : 'Link Email'}
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-[22px] bg-[#85CDAE]/15 border border-[#85CDAE]/40 flex items-center gap-3 text-xs text-[#1B1B1B]">
          <ShieldCheck className="w-5 h-5 text-[#85CDAE] shrink-0" />
          <div>
            <span className="font-bold">Registered Free Workspace Active:</span> Indefinite retention &amp; expanded multi-doc limits enabled for{' '}
            <span className="font-mono">{user?.email || 'your account'}</span>.
          </div>
        </div>
      )}

      {/* Live Quota Progress Bars */}
      {quotaBars.length > 0 && (
        <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1B1B1B] font-heading">
              Usage &amp; Daily Quotas
            </h2>
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="text-xs font-semibold text-[#C63623] hover:text-[#FF5A45] transition-colors"
            >
              View Higher Limits &rarr;
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {quotaBars.map((q) => {
              const pct = q.max > 0 ? Math.min(100, Math.round((q.used / q.max) * 100)) : 0;
              return (
                <div key={q.label} className="p-3.5 rounded-xl bg-[#FAF9F5] border border-black/5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1B1B1B]">{q.label}</span>
                    <span className="font-mono text-[#1B1B1B]/70 tabular-nums">
                      {q.used} / {q.max}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-black/5 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pct >= 90 ? 'bg-[#FF5A45]' : pct >= 60 ? 'bg-[#9D92F4]' : 'bg-[#85CDAE]'
                      }`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Language & Auto-OCR Preferences */}
      {form && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Language Preferences */}
          <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Languages className="w-4 h-4 text-[#9D92F4]" />
              <h2 className="text-sm font-bold text-[#1B1B1B] font-display">Language Defaults</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#1B1B1B]/80 mb-1">UI Language</label>
                <select
                  value={form.ui_language}
                  onChange={(e) => setForm({ ...form, ui_language: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#1B1B1B]/80 mb-1">Default Ask Doc AI Language</label>
                <select
                  value={form.default_ai_language}
                  onChange={(e) => setForm({ ...form, default_ai_language: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#1B1B1B]/80 mb-1">
                  Default Translation Target Language
                </label>
                <select
                  value={form.default_translation_language}
                  onChange={(e) => setForm({ ...form, default_translation_language: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Default Backend Auto-OCR Settings */}
          <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanText className="w-4 h-4 text-[#85CDAE]" />
                <h2 className="text-sm font-bold text-[#1B1B1B] font-display">
                  Default Backend Auto-OCR (Tesseract.js WASM)
                </h2>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                  form.auto_ocr_enabled ? 'bg-[#85CDAE]/25 text-[#1B1B1B]' : 'bg-[#F0EFEB] text-[#1B1B1B]/50'
                }`}
              >
                {form.auto_ocr_enabled ? 'ACTIVE' : 'DISABLED'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#FAF9F5] border border-black/5 cursor-pointer">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Automatically OCR scanned PDFs &amp; images</div>
                  <div className="text-[11px] text-[#1B1B1B]/60">
                    Triggers automatically during upload ingestion when pages have &lt; 30 characters.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.auto_ocr_enabled}
                  onChange={(e) => setForm({ ...form, auto_ocr_enabled: e.target.checked })}
                  className="rounded border-black/20"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#FAF9F5] border border-black/5 cursor-pointer">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Flag low-confidence OCR tokens (&lt; 75%)</div>
                  <div className="text-[11px] text-[#1B1B1B]/60">
                    Stores bounding spans in page metadata for human review.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.flag_low_confidence_ocr}
                  onChange={(e) => setForm({ ...form, flag_low_confidence_ocr: e.target.checked })}
                  className="rounded border-black/20"
                />
              </label>

              <div>
                <div className="font-semibold text-[#1B1B1B]/80 mb-1.5">Default OCR Script Priority</div>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {[
                    { label: 'English + Tamil', langs: ['eng', 'tam'] },
                    { label: 'Hindi + English', langs: ['hin', 'eng'] },
                    { label: 'Multi-Script Indic', langs: ['eng', 'tam', 'hin', 'tel', 'mal', 'kan'] },
                  ].map((preset) => {
                    const active =
                      preset.langs.length === (form.ocr_languages || []).length &&
                      preset.langs.every((l) => (form.ocr_languages || []).includes(l));
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setForm({ ...form, ocr_languages: preset.langs })}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-[#1B1B1B] text-white'
                            : 'bg-[#F0EFEB] text-[#5C5B56] hover:text-[#1B1B1B]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="font-semibold text-[#1B1B1B]/80 mb-1.5">OCR Recognition Languages</div>
                <div className="flex flex-wrap gap-1.5">
                  {OCR_LANGUAGE_CHOICES.map((lang) => {
                    const active = (form.ocr_languages || []).includes(lang.code);
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => handleToggleOcrLang(lang.code)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          active
                            ? 'bg-[#1B1B1B] text-white border-[#1B1B1B]'
                            : 'bg-[#FAF9F5] text-[#1B1B1B]/70 border-black/10'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* AI Privacy Mode & Accessibility */}
          <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#FF5A45]" />
              <h2 className="text-sm font-bold text-[#1B1B1B] font-display">
                Privacy Mode &amp; Accessibility
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#1B1B1B]/80 mb-1">AI Provider Routing Policy</label>
                <select
                  value={form.ai_privacy_mode}
                  onChange={(e) =>
                    setForm({ ...form, ai_privacy_mode: e.target.value as 'cloud_failover' | 'local_only' })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  <option value="cloud_failover">Cloud Multi-Provider Failover (Groq / Gemini / OpenRouter)</option>
                  <option value="local_only">Local / Self-Hosted ML Only (No external LLM calls)</option>
                </select>
              </div>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#FAF9F5] border border-black/5 cursor-pointer">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#1B1B1B]/60" />
                  <div>
                    <div className="font-semibold text-[#1B1B1B]">Reduced Motion</div>
                    <div className="text-[11px] text-[#1B1B1B]/60">
                      Disables smooth scroll transitions, diff pulse animations, and drawer springs.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.reduced_motion}
                  onChange={(e) => setForm({ ...form, reduced_motion: e.target.checked })}
                  className="rounded border-black/20"
                />
              </label>

              {/* Interface Density Control */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF9F5] border border-black/5">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Interface Density</div>
                  <div className="text-[11px] text-[#1B1B1B]/60">
                    Adjust table spacing and split-pane padding for contract inspection.
                  </div>
                </div>
                <div className="inline-flex p-0.5 rounded-full bg-[#ECEAE2]">
                  {(['comfortable', 'compact'] as const).map((modeOpt) => (
                    <button
                      key={modeOpt}
                      type="button"
                      onClick={() => setDensity(modeOpt)}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize transition-colors ${
                        density === modeOpt ? 'bg-white text-[#1B1B1B] shadow-2xs' : 'text-[#5C5B56]'
                      }`}
                    >
                      {modeOpt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Keyboard Shortcuts Reference Trigger */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF9F5] border border-black/5">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Keyboard Shortcuts Quick Reference</div>
                  <div className="text-[11px] text-[#1B1B1B]/60">
                    Navigation keybindings for sidebar, inspector, and shortcuts (press ?).
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsShortcutsModalOpen(true)}
                  className="px-3 py-1.5 rounded-full bg-white border border-[#E6E4DF] hover:border-[#1B1B1B] text-[11px] font-semibold text-[#1B1B1B]"
                >
                  View Bindings
                </button>
              </div>
            </div>
          </div>

          {/* Data Export & Deletion Controls */}
          <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#1B1B1B]" />
              <h2 className="text-sm font-bold text-[#1B1B1B] font-display">
                Data Governance &amp; Purge Controls
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <button
                type="button"
                onClick={handleExportMyData}
                disabled={exporting}
                className="w-full flex items-center justify-between p-3.5 rounded-xl bg-[#FAF9F5] hover:bg-[#F0EFEB] border border-black/10 text-left transition-colors"
              >
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Export My Workspace Data (JSON)</div>
                  <div className="text-[11px] text-[#1B1B1B]/60">
                    Downloads document metadata, settings, revisions, and run history.
                  </div>
                </div>
                {exporting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#1B1B1B]" />
                ) : (
                  <Download className="w-4 h-4 text-[#1B1B1B]" />
                )}
              </button>

              {!confirmPurge ? (
                <button
                  type="button"
                  onClick={() => setConfirmPurge(true)}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-[#FF5A45]/10 hover:bg-[#FF5A45]/15 border border-[#FF5A45]/30 text-left transition-colors"
                >
                  <div>
                    <div className="font-semibold text-[#FF5A45]">Delete All Workspace Data</div>
                    <div className="text-[11px] text-[#FF5A45]/80">
                      Permanently deletes your documents, chunks, revisions, runs, and storage objects.
                    </div>
                  </div>
                  <Trash2 className="w-4 h-4 text-[#FF5A45]" />
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#FF5A45]/15 border border-[#FF5A45] space-y-2.5">
                  <div className="font-bold text-[#FF5A45]">
                    Confirm irreversible purge of all documents &amp; history in your workspace?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteGuestData}
                      disabled={purging}
                      className="px-4 py-1.5 rounded-lg bg-[#FF5A45] text-white font-semibold"
                    >
                      {purging ? 'Purging...' : 'Yes, Delete All Data'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPurge(false)}
                      className="px-4 py-1.5 rounded-lg bg-white text-[#1B1B1B] font-semibold border border-black/10"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
