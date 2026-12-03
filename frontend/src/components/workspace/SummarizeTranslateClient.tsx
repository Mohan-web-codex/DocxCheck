'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Download,
  FileText,
  Languages,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { SummarizeClient } from '@/components/workspace/SummarizeClient';
import { TranslateClient } from '@/components/workspace/TranslateClient';
import { api, ApiError, SummaryRun } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

type UnifiedMode = 'summarize' | 'translate' | 'summarize_and_translate';

const TARGET_LANGUAGES = [
  { code: 'ta', name: 'Tamil (தமிழ்)' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'te', name: 'Telugu (తెలుగు)' },
  { code: 'ml', name: 'Malayalam (മലയാളം)' },
  { code: 'kn', name: 'Kannada (ಕನ್ನಡ)' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
  { code: 'ar', name: 'Arabic (العربية)' },
  { code: 'ja', name: 'Japanese (日本語)' },
  { code: 'zh', name: 'Chinese (中文)' },
  { code: 'en', name: 'English' },
];

export const SummarizeTranslateClient: React.FC = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const modeParam = searchParams.get('mode') as UnifiedMode | null;

  const { documents, workspaceSettings, refreshQuotas } = useWorkspace();

  const [activeTab, setActiveTab] = useState<UnifiedMode>(
    modeParam && ['summarize', 'translate', 'summarize_and_translate'].includes(modeParam)
      ? modeParam
      : 'summarize'
  );

  // Handoff & Summarize + Translate combined pipeline state
  const [handoffSummary, setHandoffSummary] = useState<SummaryRun | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [targetLang, setTargetLang] = useState<string>(
    workspaceSettings?.default_translation_language || 'ta'
  );
  const [runningCombined, setRunningCombined] = useState<boolean>(false);
  const [combinedSummary, setCombinedSummary] = useState<SummaryRun | null>(null);
  const [combinedError, setCombinedError] = useState<string | null>(null);
  const [downloadingFmt, setDownloadingFmt] = useState<string | null>(null);

  useEffect(() => {
    if (modeParam && ['summarize', 'translate', 'summarize_and_translate'].includes(modeParam)) {
      setActiveTab(modeParam);
    }
  }, [modeParam]);

  useEffect(() => {
    if (documents.length > 0 && selectedDocIds.length === 0) {
      setSelectedDocIds([documents[0].id]);
    }
  }, [documents, selectedDocIds.length]);

  const handleSelectTab = (mode: UnifiedMode) => {
    setActiveTab(mode);
    router.replace(`/workspace/summarize-translate?mode=${mode}`, { scroll: false });
  };

  const handleTranslateHandoff = (summary: SummaryRun, docIds: string[]) => {
    setHandoffSummary(summary);
    if (docIds.length > 0) setSelectedDocIds(docIds);
    handleSelectTab('summarize_and_translate');
  };

  const handleRunSummarizeAndTranslate = async () => {
    if (selectedDocIds.length === 0) return;
    setRunningCombined(true);
    setCombinedError(null);
    try {
      const created = await api.summaries.create({
        documentIds: selectedDocIds,
        style: 'executive',
        lengthPreset: 'balanced',
        outputLanguage: targetLang,
      });

      if (created.jobId) {
        await api.jobs.pollUntilComplete(created.jobId, 1000, 60);
      }

      const fresh = await api.summaries.get(created.summaryId);
      setCombinedSummary(fresh.summary);
      setHandoffSummary(fresh.summary);
      await refreshQuotas();
    } catch (err: any) {
      setCombinedError(err instanceof ApiError ? err.message : 'Failed to execute Summarize & Translate.');
    } finally {
      setRunningCombined(false);
    }
  };

  const activeResult = combinedSummary || handoffSummary;

  const handleDownloadFormatted = async (format: 'md' | 'pdf' | 'docx') => {
    if (!activeResult) return;
    setDownloadingFmt(format);
    setCombinedError(null);

    try {
      const mdText = await api.summaries.exportReport(activeResult.id, 'md');

      if (format === 'md') {
        const blob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `summary_${activeResult.outputLanguage}.md`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } else if (format === 'pdf') {
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const page = pdfDoc.addPage([612, 792]);
        const safeText = mdText.replace(/[^\x20-\x7E\n]/g, '?');
        const lines = safeText.split('\n').slice(0, 42);
        let y = 740;
        for (const line of lines) {
          page.drawText(line.slice(0, 88), { x: 48, y, size: 10, font });
          y -= 15;
          if (y < 48) break;
        }
        const bytes = await pdfDoc.save();
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `summary_${activeResult.outputLanguage}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } else {
        // DOCX download via Evidence Report compile or Word-compatible HTML/DOCX wrapper
        const rep = await api.reports.create({
          title: `Translated Summary (${activeResult.outputLanguage.toUpperCase()})`,
          reportType: 'executive_brief',
          sourceDocumentIds: selectedDocIds,
          reviewNotes: activeResult.summaryPayload?.overview || mdText.slice(0, 1200),
        });
        const docxBlob = await api.reports.exportReport(rep.report.id, 'docx');
        const blob =
          typeof docxBlob === 'string'
            ? new Blob([docxBlob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
            : docxBlob;
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `summary_${activeResult.outputLanguage}.docx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }
    } catch (err: any) {
      setCombinedError(err instanceof ApiError ? err.message : `Download ${format.toUpperCase()} failed.`);
    } finally {
      setDownloadingFmt(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-canvas">
      {/* Unified Top Bar */}
      <div className="bg-white border-b border-[#E2DFD6] px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-xl font-display font-semibold text-[#171614] tracking-tight">
            Summarize &amp; Translate Intelligence
          </h1>
          <p className="text-xs text-[#525049] mt-0.5">
            Cited synthesis, structure-preserving localization, and one-click multilingual summary handoff.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 bg-[#EFECE4] p-1 rounded-full border border-[#E2DFD6]">
          {[
            { id: 'summarize' as const, label: 'Summarize', icon: Sparkles },
            { id: 'translate' as const, label: 'Translate Directly', icon: Languages },
            { id: 'summarize_and_translate' as const, label: 'Summarize & Translate', icon: ArrowRight },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`relative px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                  active ? 'text-white' : 'text-[#525049] hover:text-[#171614]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sum-trans-active-tab"
                    transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
                    className="absolute inset-0 rounded-full bg-[#171614] z-0"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="flex-1 flex flex-col"
        >

      {/* Mode 1: Summarize */}
      {activeTab === 'summarize' && (
        <SummarizeClient onTranslateHandoff={handleTranslateHandoff} />
      )}

      {/* Mode 2: Translate Directly */}
      {activeTab === 'translate' && (
        <TranslateClient
          initialDocId={selectedDocIds[0]}
          initialTargetLang={targetLang}
        />
      )}

      {/* Mode 3: Unified Summarize & Translate Pipeline */}
      {activeTab === 'summarize_and_translate' && (
        <div className="p-6 max-w-6xl w-full mx-auto space-y-6">
          <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#1B1B1B] font-display">
                  One-Click Multilingual Cited Summary
                </h2>
                <p className="text-xs text-[#1B1B1B]/60 mt-0.5">
                  Synthesizes selected documents with page citations directly into your chosen target language.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Target language"
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-xs font-medium text-[#1B1B1B]"
                >
                  {TARGET_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>

                <div className="flex flex-col items-end gap-1">
                  <button
                    type="button"
                    onClick={handleRunSummarizeAndTranslate}
                    disabled={runningCombined || selectedDocIds.length === 0}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#171614] hover:bg-black text-white text-xs font-semibold disabled:opacity-45"
                  >
                    {runningCombined ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#C93B26]" />
                    )}
                    <span>{runningCombined ? 'Synthesizing & Translating...' : 'Run Summarize & Translate'}</span>
                  </button>
                  {selectedDocIds.length === 0 && (
                    <span className="text-[11px] text-[#525049]">
                      Select 1+ documents below to synthesize &amp; translate
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {documents.map((doc) => {
                const selected = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() =>
                      setSelectedDocIds((prev) =>
                        prev.includes(doc.id) ? prev.filter((id) => id !== doc.id) : [...prev, doc.id]
                      )
                    }
                    className={`p-3 rounded-xl border text-left text-xs flex items-center gap-2 transition-colors ${
                      selected
                        ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#171614] font-semibold'
                        : 'bg-[#FAF9F5] border-[#E2DFD6] text-[#525049]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 text-[#1D4ED8]" />
                    <span className="truncate">{doc.title}</span>
                  </button>
                );
              })}
            </div>

            {combinedError && (
              <div className="p-3 rounded-xl bg-[#FF5A45]/10 border border-[#FF5A45]/30 text-xs text-[#FF5A45]">
                {combinedError}
              </div>
            )}
          </div>

          {activeResult?.summaryPayload && (
            <div className="p-6 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B1B1B] font-display">
                    Output ({activeResult.outputLanguage.toUpperCase()})
                  </h3>
                  <p className="text-xs text-[#1B1B1B]/60">
                    {activeResult.citations?.length || 0} cited passages verified across {activeResult.summaryPayload.documentCount} document(s)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(['docx', 'pdf', 'md'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleDownloadFormatted(fmt)}
                      disabled={!!downloadingFmt}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F0EFEB] hover:bg-black/10 text-xs font-semibold uppercase text-[#1B1B1B]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{downloadingFmt === fmt ? '...' : fmt}</span>
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-sm text-[#1B1B1B] leading-relaxed whitespace-pre-line">
                {activeResult.summaryPayload.overview}
              </p>

              {(activeResult.summaryPayload.keyFindings || []).length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#1B1B1B]/60">
                    Key Findings
                  </div>
                  {(activeResult.summaryPayload.keyFindings || []).map((f, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-[#FAF9F5] border border-black/5 text-xs text-[#1B1B1B]">
                      {f.point}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
