'use client';

import React, { useEffect, useState } from 'react';
import { Check, Download, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const SettingsClient: React.FC = () => {
  const { workspaceSettings, refreshSettings, refreshDocuments, density, setDensity } = useWorkspace();
  const [uiLang, setUiLang] = useState('en');
  const [defaultTarget, setDefaultTarget] = useState('ta');
  const [ocrPriority, setOcrPriority] = useState('en+ta');
  const [flagLowOcr, setFlagLowOcr] = useState(true);
  const [privacyMode, setPrivacyMode] = useState<'cloud_failover' | 'local_only'>('cloud_failover');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (workspaceSettings) {
      setUiLang(workspaceSettings.ui_language || 'en');
      setDefaultTarget(workspaceSettings.default_translation_language || 'ta');
      setFlagLowOcr(Boolean(workspaceSettings.flag_low_confidence_ocr));
      setPrivacyMode(workspaceSettings.ai_privacy_mode || 'cloud_failover');
      setReducedMotion(Boolean(workspaceSettings.reduced_motion));
    }
  }, [workspaceSettings]);

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await api.settings.update({
        ui_language: uiLang,
        default_translation_language: defaultTarget,
        flag_low_confidence_ocr: flagLowOcr,
        ai_privacy_mode: privacyMode,
        reduced_motion: reducedMotion,
      });
      await refreshSettings();
      setMsg('Workspace settings saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl w-full mx-auto space-y-5 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold text-[#141413]">Settings</h1>
          <p className="text-xs text-[#57534E]">Language calibration, Auto-OCR scripts, privacy, and display density.</p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#141413] text-white text-xs font-semibold"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>Save Settings</span>
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-[#EEF6F1] border border-[#C3DFCE] text-xs text-[#1F6E43] font-medium">{msg}</div>
      )}

      {/* Language & Auto-OCR */}
      <div className="editorial-card p-6 space-y-4">
        <h2 className="text-sm font-heading font-bold text-[#141413]">Language &amp; Backend Auto-OCR</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 text-xs">
            <span className="text-[#57534E] font-medium">Interface Language</span>
            <select
              value={uiLang}
              onChange={(e) => setUiLang(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8]"
            >
              <option value="en">English (US)</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="hi">Hindi (हिन्दी)</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#57534E] font-medium">Default Translation Target</span>
            <select
              value={defaultTarget}
              onChange={(e) => setDefaultTarget(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8]"
            >
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="te">Telugu (తెలుగు)</option>
              <option value="ml">Malayalam (മലയാളം)</option>
              <option value="kn">Kannada (ಕನ್ನಡ)</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'en+ta', label: 'English + Tamil' },
            { id: 'en+hi', label: 'Hindi + English' },
            { id: 'indic', label: 'Auto-Detect Full Indic Script' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOcrPriority(p.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                ocrPriority === p.id ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#F3F0E8] text-[#141413] border-[#E6E2D8]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <label className="flex items-center justify-between text-xs pt-2 cursor-pointer">
          <span className="text-[#141413] font-medium">Flag low-confidence OCR spans</span>
          <input type="checkbox" checked={flagLowOcr} onChange={(e) => setFlagLowOcr(e.target.checked)} className="accent-[#D9381E]" />
        </label>
      </div>

      {/* Privacy & Data Controls */}
      <div className="editorial-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-heading font-bold text-[#141413]">
          <ShieldCheck className="w-4 h-4 text-[#1F6E43]" />
          <span>Privacy &amp; Data Controls</span>
        </div>
        <div className="p-3.5 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] text-xs text-[#57534E]">
          Documents are tenant-isolated and auto-cleaned after 24h for guest sessions.
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { id: 'cloud_failover' as const, title: 'Hybrid Routing (Cache + Cloud Failover)', desc: 'Fast encrypted routing with Gemini failover.' },
            { id: 'local_only' as const, title: 'Strict Private Mode', desc: 'Restrict processing to local deterministic workers.' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setPrivacyMode(m.id)}
              className={`p-3.5 rounded-xl border text-left text-xs ${
                privacyMode === m.id ? 'bg-[#FBF9F5] border-[#D9381E]' : 'bg-white border-[#E6E2D8]'
              }`}
            >
              <div className="font-semibold text-[#141413]">{m.title}</div>
              <div className="text-[#57534E] mt-1">{m.desc}</div>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={async () => {
              const data = await api.settings.exportData();
              const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'docxcheck_workspace_export.json';
              a.click();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] text-xs font-semibold text-[#141413]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export My Data (JSON)</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await api.settings.deleteGuestData();
              await refreshDocuments();
              setMsg('All guest workspace documents cleared.');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs font-semibold text-[#D9381E]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete All Guest Data</span>
          </button>
        </div>
      </div>

      {/* Accessibility & Display */}
      <div className="editorial-card p-6 space-y-4">
        <h2 className="text-sm font-heading font-bold text-[#141413]">Accessibility &amp; Display</h2>
        <label className="flex items-center justify-between text-xs cursor-pointer">
          <span className="font-medium text-[#141413]">Reduced Motion</span>
          <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} className="accent-[#D9381E]" />
        </label>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#141413]">Interface Density</span>
          <div className="inline-flex p-1 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8]">
            {(['comfortable', 'compact'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDensity(d)}
                className={`px-3 py-1 rounded-lg capitalize font-semibold ${
                  density === d ? 'bg-white text-[#141413]' : 'text-[#57534E]'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
