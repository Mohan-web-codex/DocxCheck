'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Languages, Loader2 } from 'lucide-react';
import { api, TranslationJob, TranslationSegment } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const TARGET_LANGS = [
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'es', label: 'Spanish (Español)' },
];

export interface TranslateClientProps {
  initialDocIds?: string[];
}

export const TranslateClient: React.FC<TranslateClientProps> = ({ initialDocIds }) => {
  const { documents } = useWorkspace();
  const [docId, setDocId] = useState(initialDocIds?.[0] || '');
  const [targetLanguage, setTargetLanguage] = useState('ta');
  const [running, setRunning] = useState(false);
  const [job, setJob] = useState<TranslationJob | null>(null);
  const [segments, setSegments] = useState<TranslationSegment[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!docId && documents.length > 0) {
      setDocId(documents[0].id);
    }
  }, [docId, documents]);

  const handleTranslate = async () => {
    if (!docId) {
      setError('Select a document to translate.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const created = await api.translations.create({ documentId: docId, targetLanguage });
      await api.jobs.pollUntilComplete(created.job.id, 700, 60);
      const full = await api.translations.get(created.translation.id);
      setJob(full.translation);
      setSegments(full.segments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start">
      <div className="editorial-card p-5 space-y-4">
        <div className="text-xs font-heading font-bold text-[#141413]">Document &amp; Script Calibration</div>
        <select
          value={docId}
          onChange={(e) => setDocId(e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] text-xs font-medium"
        >
          <option value="">Select document...</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>{d.title}</option>
          ))}
        </select>

        <div className="flex flex-wrap gap-1.5">
          {TARGET_LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setTargetLanguage(l.code)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                targetLanguage === l.code ? 'bg-[#141413] text-white border-[#141413]' : 'bg-white text-[#141413] border-[#E6E2D8]'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleTranslate}
          disabled={running}
          className="w-full py-2.5 rounded-xl bg-[#D9381E] hover:bg-[#B82E18] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
          <span>{running ? 'Translating...' : 'Translate Document'}</span>
        </button>
      </div>

      <div className="editorial-card p-6 min-h-[420px] space-y-4">
        <div className="flex items-center justify-between border-b border-[#ECE9E0] pb-3">
          <h2 className="text-sm font-heading font-bold text-[#141413]">Side-by-Side Localized Segments</h2>
          {job && <span className="text-[11px] font-mono text-[#1F6E43] font-semibold">Target: {job.targetLanguage.toUpperCase()}</span>}
        </div>
        {segments.length === 0 ? (
          <p className="text-xs text-[#57534E] py-12 text-center">
            Run a translation to inspect aligned source and target segments.
          </p>
        ) : (
          <div className="space-y-3">
            {segments.map((seg) => (
              <div key={seg.id} className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] text-xs">
                <div className="text-[#57534E]">{seg.sourceText}</div>
                <div className="text-[#141413] font-medium">{seg.translatedText}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
