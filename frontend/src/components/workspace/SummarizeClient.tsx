'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Loader2, Sparkles, UploadCloud } from 'lucide-react';
import { api, SummaryLengthPreset, SummaryRun, SummaryStyle } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const STYLE_CARDS: Array<{ id: SummaryStyle; title: string; desc: string }> = [
  { id: 'executive', title: 'Executive Brief', desc: 'Concise leadership digest' },
  { id: 'detailed', title: 'Detailed Breakdown', desc: 'Section-by-section synthesis' },
  { id: 'action_items', title: 'Action Items & Risks', desc: 'Deadlines & risk flags' },
  { id: 'multi_doc_synthesis', title: 'Multi-Doc Synthesis', desc: 'Cross-document metrics' },
];

const INDIC_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
];

export interface SummarizeClientProps {
  onTranslateHandoff?: (summary: SummaryRun, docIds: string[]) => void;
}

export const SummarizeClient: React.FC<SummarizeClientProps> = ({ onTranslateHandoff }) => {
  const { documents, refreshDocuments, refreshQuotas } = useWorkspace();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [style, setStyle] = useState<SummaryStyle>('executive');
  const [lengthPreset, setLengthPreset] = useState<SummaryLengthPreset>('balanced');
  const [outputLanguage, setOutputLanguage] = useState('en');
  const [running, setRunning] = useState(false);
  const [activeSummary, setActiveSummary] = useState<SummaryRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (documents.length > 0 && selectedIds.length === 0) {
      setSelectedIds([documents[0].id]);
    }
  }, [documents, selectedIds.length]);

  const handleUpload = async (file: File) => {
    setError(null);
    try {
      const res = await api.documents.uploadFile(file);
      await api.jobs.pollUntilComplete(res.job.id, 600, 45);
      await refreshDocuments();
      await refreshQuotas();
      setSelectedIds((p) => [...p, res.document.id]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleGenerate = async () => {
    if (selectedIds.length === 0) {
      setError('Select or upload at least one document.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const created = await api.summaries.create({
        documentIds: selectedIds,
        style,
        lengthPreset,
        outputLanguage,
      });
      await api.jobs.pollUntilComplete(created.job.id, 700, 60);
      const fresh = await api.summaries.get(created.summary.id);
      setActiveSummary(fresh.summary);
      if (onTranslateHandoff) onTranslateHandoff(fresh.summary, selectedIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Summarization failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[350px_1fr] gap-6 items-start">
      {/* Left Intake Rail */}
      <div className="editorial-card p-5 space-y-5">
        <div className="space-y-3">
          <div className="text-xs font-heading font-bold text-[#141413]">Document Intake</div>
          <label className="block rounded-xl border border-dashed border-[#D6D0C2] hover:border-[#D9381E] bg-[#FBF9F5] p-4 text-center cursor-pointer transition-colors">
            <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])} />
            <UploadCloud className="w-5 h-5 mx-auto text-[#57534E] mb-1" />
            <div className="text-xs font-semibold text-[#141413]">Drop PDF, DOCX or Browse</div>
            <div className="text-[11px] text-[#57534E]">Up to 50 MB &middot; Auto-OCR enabled</div>
          </label>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {documents.map((d) => {
              const active = selectedIds.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedIds((p) => (active ? p.filter((x) => x !== d.id) : [...p, d.id]))}
                  className={`w-full px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between ${
                    active ? 'bg-[#F3F0E8] border-[#141413] font-semibold' : 'bg-white border-[#E6E2D8] text-[#57534E]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FileText className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                    <span className="truncate">{d.title}</span>
                  </span>
                  <span className="font-mono text-[10px]">{d.currentVersion?.pageCount || 1}p</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-heading font-bold text-[#141413]">Summary Mode</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {STYLE_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setStyle(card.id)}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  style === card.id ? 'bg-[#141413] text-white border-[#141413]' : 'bg-[#F3F0E8] text-[#141413] border-[#E6E2D8]'
                }`}
              >
                <div className="text-xs font-semibold leading-snug">{card.title}</div>
                <div className={`text-[10px] mt-0.5 ${style === card.id ? 'text-white/75' : 'text-[#57534E]'}`}>{card.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-heading font-bold text-[#141413]">Output Length</div>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8]">
            {(['concise', 'balanced', 'comprehensive'] as const).map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => setLengthPreset(len)}
                className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize ${
                  lengthPreset === len ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#57534E]'
                }`}
              >
                {len === 'comprehensive' ? 'Deep' : len}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-heading font-bold text-[#141413]">Target Language (Indic &amp; Global)</div>
          <div className="flex flex-wrap gap-1.5">
            {INDIC_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => setOutputLanguage(lang.code)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                  outputLanguage === lang.code
                    ? 'bg-[#141413] text-white border-[#141413]'
                    : 'bg-white text-[#141413] border-[#E6E2D8]'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-[11px] text-[#D9381E] flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={running}
          className="w-full py-2.5 rounded-xl bg-[#D9381E] hover:bg-[#B82E18] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{running ? 'Generating Synthesis...' : 'Generate Summary & Translation'}</span>
        </button>
      </div>

      {/* Right White-Paper Synthesis Dossier */}
      <div className="editorial-card p-6 sm:p-8 min-h-[460px] space-y-6">
        {!activeSummary?.summaryPayload ? (
          <div className="py-16 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-[#1F6E43] mx-auto" />
            <h2 className="text-lg font-display font-semibold text-[#141413]">Structured Synthesis Dossier</h2>
            <p className="text-xs text-[#57534E] max-w-md mx-auto">
              Select documents, summary style, and optional Indic target language on the left to generate a cited white-paper brief.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <h2 className="text-2xl font-display font-semibold text-[#141413]">Executive Synthesis</h2>
            <div className="space-y-2">
              <h3 className="text-sm font-heading font-bold text-[#141413]">1. Executive Overview</h3>
              <p className="p-4 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] text-xs leading-relaxed text-[#141413]">
                {activeSummary.summaryPayload.overview}
              </p>
            </div>
            {(activeSummary.summaryPayload.keyFindings || []).length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-heading font-bold text-[#141413]">2. Core Key Findings</h3>
                <div className="space-y-2">
                  {activeSummary.summaryPayload.keyFindings.map((f, i) => (
                    <div key={i} className="p-3.5 rounded-xl bg-white border border-[#E6E2D8] text-xs space-y-1">
                      <div className="font-semibold text-[#141413]">{f.point}</div>
                      {f.citations && f.citations.length > 0 && (
                        <span className="inline-block px-2 py-0.5 rounded bg-[#EFF4F8] text-[#3B5978] font-mono text-[10px]">
                          Citations: {f.citations.join(', ')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
