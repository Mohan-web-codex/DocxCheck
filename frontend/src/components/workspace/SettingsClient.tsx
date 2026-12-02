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

      {/* Live Quota Progress Bars matching Settings.png */}
      {quotaBars.length > 0 && (
        <div className="p-6 rounded-[24px] bg-white border border-[#E6E4DF] shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#1B1B1B] font-heading">Usage &amp; Daily Quotas</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F0EFEB] text-[10px] font-mono font-semibold text-[#5C5B56]">
                  {isGuest ? 'Guest Plan · Daily Reset' : 'Free Account · Expanded'}
                </span>
              </div>
              <p className="text-xs text-[#5C5B56] mt-0.5">
                Daily computation, Auto-OCR parsing, and model invocation limits across your workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="text-xs font-semibold text-[#C63623] hover:text-[#FF5A45] transition-colors"
            >
              View Higher Limits &rarr;
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {quotaBars.map((q) => {
              const pct = q.max > 0 ? Math.min(100, Math.round((q.used / q.max) * 100)) : 0;
              return (
                <div key={q.label} className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1B1B1B]">{q.label}</span>
                    <span className="font-mono font-bold text-[#1B1B1B] tabular-nums">
                      {q.used} / {q.max}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#ECEAE2] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pct >= 80 ? 'bg-[#C63623]' : 'bg-[#1B1B1B]'
                      }`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#7A7870]">
                    <span>Daily quota</span>
                    <span className={pct >= 80 ? 'text-[#C63623] font-bold' : ''}>{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Single-Column Full-Width Settings Stack matching DocxCheck — Platform Settings & Workspace Calibration.png */}
      {form && (
        <div className="space-y-6">
          {/* Card 1: Language & Backend Auto-OCR */}
          <div className="p-6 rounded-[24px] bg-white border border-[#E6E4DF] shadow-2xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#1B1B1B] font-heading">Language &amp; Backend Auto-OCR</h2>
              <p className="text-xs text-[#5C5B56] mt-0.5">
                Configure interface localization, translation defaults, and backend Tesseract Auto-OCR recognition pipelines.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-[#1B1B1B] mb-1.5">Interface Language</label>
                <select
                  value={form.ui_language}
                  onChange={(e) => setForm({ ...form, ui_language: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#1B1B1B] mb-1.5">Default AI Response Language</label>
                <select
                  value={form.default_ai_language}
                  onChange={(e) => setForm({ ...form, default_ai_language: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#1B1B1B] mb-1.5">Default Translation Target</label>
                <select
                  value={form.default_translation_language}
                  onChange={(e) => setForm({ ...form, default_translation_language: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F5] text-[#1B1B1B]"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Inner Warm Subcard: Backend Auto-OCR Pipeline */}
            <div className="p-5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B1B1B]">
                    Backend Auto-OCR Pipeline (Tesseract.js WASM)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      form.auto_ocr_enabled ? 'bg-[#85CDAE]/25 text-[#1F7A54]' : 'bg-[#ECEAE2] text-[#5C5B56]'
                    }`}
                  >
                    {form.auto_ocr_enabled ? 'Active for uploads' : 'Disabled'}
                  </span>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#1B1B1B]">
                  <input
                    type="checkbox"
                    checked={form.auto_ocr_enabled}
                    onChange={(e) => setForm({ ...form, auto_ocr_enabled: e.target.checked })}
                    className="rounded border-[#D6D3CB]"
                  />
                  <span>Auto-OCR scanned files</span>
                </label>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#1B1B1B]">Default OCR Script Priority</div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: 'English + Tamil', langs: ['eng', 'tam'] },
                    { label: 'Hindi + English', langs: ['hin', 'eng'] },
                    { label: 'Auto-Detect Full Indic Script', langs: ['eng', 'tam', 'hin', 'tel', 'mal', 'kan'] },
                  ].map((preset) => {
                    const active =
                      preset.langs.length === (form.ocr_languages || []).length &&
                      preset.langs.every((l) => (form.ocr_languages || []).includes(l));
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setForm({ ...form, ocr_languages: preset.langs })}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#1B1B1B] text-white'
                            : 'bg-white border border-[#E6E4DF] text-[#5C5B56] hover:text-[#1B1B1B]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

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
                          : 'bg-white text-[#5C5B56] border-[#E6E4DF]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>

              <label className="pt-2 border-t border-[#ECEAE2] flex items-center justify-between gap-4 cursor-pointer text-xs">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Flag low-confidence OCR spans (&lt; 75%)</div>
                  <div className="text-[11px] text-[#5C5B56]">
                    Highlights ambiguous characters or low-DPI spans during Comparison and Translation previews.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.flag_low_confidence_ocr}
                  onChange={(e) => setForm({ ...form, flag_low_confidence_ocr: e.target.checked })}
                  className="rounded border-[#D6D3CB]"
                />
              </label>
            </div>
          </div>

          {/* Card 2: Privacy & Data Controls */}
          <div className="p-6 rounded-[24px] bg-white border border-[#E6E4DF] shadow-2xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#1B1B1B] font-heading">Privacy &amp; Data Controls</h2>
              <p className="text-xs text-[#5C5B56] mt-0.5">
                Audit workspace encryption guarantees, AI routing policies, and guest retention schedules.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-start gap-3 text-xs">
              <Lock className="w-4 h-4 text-[#1B1B1B] shrink-0 mt-0.5" />
              <div className="text-[#5C5B56] leading-relaxed">
                <strong className="text-[#1B1B1B]">24-Hour Guest Retention Guarantee:</strong> Strict workspace isolation &middot; Private encrypted storage &middot; All guest files and derived artifacts are scheduled for automated purge 24 hours after session expiry unless linked to a free account.
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#1B1B1B]">AI Routing &amp; Execution Policy</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, ai_privacy_mode: 'cloud_failover' })}
                  className={`p-4 rounded-2xl border text-left transition-all space-y-1 ${
                    form.ai_privacy_mode === 'cloud_failover'
                      ? 'bg-[#FAF9F5] border-[#FF5A45] ring-1 ring-[#FF5A45]/25'
                      : 'bg-white border-[#E6E4DF] hover:border-[#1B1B1B]/30'
                  }`}
                >
                  <div className="font-bold text-[#1B1B1B] flex items-center justify-between">
                    <span>Cloud Multi-Provider Failover</span>
                    {form.ai_privacy_mode === 'cloud_failover' && <Check className="w-4 h-4 text-[#FF5A45]" />}
                  </div>
                  <p className="text-[11px] text-[#5C5B56] leading-relaxed">
                    Routes grounded prompts across private ML service, Groq, Gemini, and OpenRouter failover tiers.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setForm({ ...form, ai_privacy_mode: 'local_only' })}
                  className={`p-4 rounded-2xl border text-left transition-all space-y-1 ${
                    form.ai_privacy_mode === 'local_only'
                      ? 'bg-[#FAF9F5] border-[#FF5A45] ring-1 ring-[#FF5A45]/25'
                      : 'bg-white border-[#E6E4DF] hover:border-[#1B1B1B]/30'
                  }`}
                >
                  <div className="font-bold text-[#1B1B1B] flex items-center justify-between">
                    <span>Self-Hosted / Deterministic Only</span>
                    {form.ai_privacy_mode === 'local_only' && <Check className="w-4 h-4 text-[#FF5A45]" />}
                  </div>
                  <p className="text-[11px] text-[#5C5B56] leading-relaxed">
                    Restricts inference strictly to private internal ML endpoints without third-party cloud LLM failover.
                  </p>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECEAE2] text-xs">
              <button
                type="button"
                onClick={handleExportMyData}
                disabled={exporting}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF9F5] hover:bg-[#F0EFEB] border border-[#E6E4DF] font-semibold text-[#1B1B1B] transition-colors"
              >
                {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Export My Data (JSON)</span>
              </button>

              {!confirmPurge ? (
                <button
                  type="button"
                  onClick={() => setConfirmPurge(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFF0ED] hover:bg-[#FFE1DB] border border-[#FF5A45]/30 font-semibold text-[#C63623] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All Guest Data</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#FFF0ED] border border-[#FF5A45]">
                  <span className="font-semibold text-[#C63623]">Confirm purge?</span>
                  <button
                    type="button"
                    onClick={handleDeleteGuestData}
                    disabled={purging}
                    className="px-3 py-1 rounded-lg bg-[#C63623] text-white font-semibold"
                  >
                    {purging ? 'Purging...' : 'Yes, Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="px-3 py-1 rounded-lg bg-white border border-[#E6E4DF] font-semibold text-[#1B1B1B]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Accessibility & Display */}
          <div className="p-6 rounded-[24px] bg-white border border-[#E6E4DF] shadow-2xs space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#1B1B1B] font-heading">Accessibility &amp; Display</h2>
              <p className="text-xs text-[#5C5B56] mt-0.5">
                Customize interface density, motion sensitivity, and keyboard navigation shortcuts.
              </p>
            </div>

            <div className="divide-y divide-[#ECEAE2] text-xs">
              <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Reduced Motion</div>
                  <div className="text-[11px] text-[#5C5B56]">
                    Disables smooth scroll transitions, diff pulse animations, and drawer springs.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.reduced_motion}
                  onChange={(e) => setForm({ ...form, reduced_motion: e.target.checked })}
                  className="rounded border-[#D6D3CB]"
                />
              </label>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Interface Density</div>
                  <div className="text-[11px] text-[#5C5B56]">
                    Adjust table padding and split-pane spacing for detailed document inspection.
                  </div>
                </div>
                <div className="inline-flex p-1 rounded-full bg-[#ECEAE2]">
                  {(['comfortable', 'compact'] as const).map((modeOpt) => (
                    <button
                      key={modeOpt}
                      type="button"
                      onClick={() => setDensity(modeOpt)}
                      className={`px-3.5 py-1 rounded-full text-[11px] font-semibold capitalize transition-colors ${
                        density === modeOpt ? 'bg-white text-[#1B1B1B] shadow-2xs' : 'text-[#5C5B56]'
                      }`}
                    >
                      {modeOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-[#1B1B1B]">Keyboard Shortcuts Quick Reference</div>
                  <div className="text-[11px] text-[#5C5B56]">
                    Power-user keybindings for sidebar collapse, inspector toggle, and shortcuts modal (press ?).
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsShortcutsModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-full bg-[#FAF9F5] border border-[#E6E4DF] hover:border-[#1B1B1B] text-[11px] font-semibold text-[#1B1B1B] shrink-0"
                >
                  View Bindings
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
