'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  FileText,
  GitCompareArrows,
  Languages,
  Loader2,
  PanelLeft,
  Paperclip,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { DocumentViewer } from './DocumentViewer';
import { InteractivePanel } from './InteractivePanel';
import { api, VerifiedCitation } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

interface SplitDashboardProps {
  initialDocId?: string | null;
}

export const SplitDashboard: React.FC<SplitDashboardProps> = ({ initialDocId = null }) => {
  const { documents, authStatus, refreshDocuments, refreshQuotas } = useWorkspace();
  const [viewMode, setViewMode] = useState<'hero' | 'split'>(initialDocId ? 'split' : 'hero');
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(initialDocId);
  const [heroPrompt, setHeroPrompt] = useState('');
  const [excludedChipIds, setExcludedChipIds] = useState<string[]>([]);
  const [pendingAutoSubmit, setPendingAutoSubmit] = useState<{ text: string; key: number } | null>(null);
  const [targetPage, setTargetPage] = useState<number | null>(null);
  const [highlightedCitation, setHighlightedCitation] = useState<VerifiedCitation | null>(null);
  const [isDraggingHero, setIsDraggingHero] = useState(false);
  const [uploadStates, setUploadStates] = useState<Array<{ name: string; progress: number; stage: string; error?: string }>>([]);
  const heroFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialDocId) {
      setActiveDocumentId(initialDocId);
      setViewMode('split');
    } else if (!activeDocumentId && documents.length > 0) {
      setActiveDocumentId(documents[0].id);
    }
  }, [initialDocId, activeDocumentId, documents]);

  const handleUploadFiles = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadStates(files.map((f) => ({ name: f.name, progress: 10, stage: 'uploading' })));

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const res = await api.documents.uploadFile(file, (pct) => {
          setUploadStates((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, progress: pct, stage: pct < 100 ? 'uploading' : 'queued' } : item))
          );
        });
        await api.jobs.pollUntilComplete(res.job.id, 700, 45, (job) => {
          setUploadStates((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, stage: `processing (${job.stage || job.status})` } : item))
          );
        });
        setUploadStates((prev) => prev.map((item, idx) => (idx === i ? { ...item, progress: 100, stage: 'completed' } : item)));
        await refreshDocuments();
        await refreshQuotas();
        setActiveDocumentId(res.document.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        setUploadStates((prev) => prev.map((item, idx) => (idx === i ? { ...item, error: msg, stage: 'failed' } : item)));
      }
    }

    setTimeout(() => {
      setUploadStates((prev) => prev.filter((item) => Boolean(item.error)));
    }, 3500);
  };

  const visibleChips = documents.filter((d) => !excludedChipIds.includes(d.id));

  if (viewMode === 'hero') {
    return (
      <div className="flex-1 w-full bg-[#FBF9F5] px-4 sm:px-6 py-5 lg:py-6 flex flex-col items-center">
        <div className="w-full max-w-4xl mx-auto space-y-5">
          <div className="text-center space-y-2 pt-2">
            <h1 className="text-3xl sm:text-[44px] leading-tight font-display font-semibold tracking-tight text-[#141413]">
              Ask your documents <span className="text-[#D9381E] italic font-normal">anything.</span>
            </h1>
            {documents.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E6E2D8] text-xs font-semibold text-[#141413] hover:border-[#D9381E] transition-colors"
                >
                  <PanelLeft className="w-3.5 h-3.5 text-[#D9381E]" />
                  <span>Open Split Reader ({documents.length} indexed)</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingHero(true);
            }}
            onDragLeave={() => setIsDraggingHero(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingHero(false);
              if (e.dataTransfer.files?.length) handleUploadFiles(e.dataTransfer.files);
            }}
            className={`editorial-card p-3.5 sm:p-4 max-w-2xl mx-auto transition-colors ${
              isDraggingHero ? 'ring-2 ring-[#D9381E] border-[#D9381E]' : ''
            }`}
          >
            <input
              ref={heroFileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.xlsx,.csv,.md,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            {visibleChips.length > 0 && (
              <div className="px-3 py-2.5 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] mb-3 flex flex-wrap items-center gap-2">
                {visibleChips.map((doc) => (
                  <div
                    key={doc.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E6E2D8] text-xs font-medium text-[#141413]"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDocumentId(doc.id);
                        setViewMode('split');
                      }}
                      className="truncate max-w-[200px] hover:text-[#D9381E] transition-colors"
                    >
                      {doc.title}
                    </button>
                    <span className="text-[11px] text-[#57534E] font-mono tabular-nums">
                      ({doc.currentVersion?.pageCount || 1} pgs)
                    </span>
                    <button
                      type="button"
                      onClick={() => setExcludedChipIds((prev) => [...prev, doc.id])}
                      aria-label={`Hide ${doc.title}`}
                      className="text-[#57534E] hover:text-[#141413] ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {uploadStates.length > 0 && (
              <div className="mb-3 space-y-1.5">
                {uploadStates.map((u, idx) => (
                  <div key={idx} className="px-3.5 py-2 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#141413] truncate">{u.name}</span>
                    {u.error ? (
                      <span className="text-[#D9381E]">{u.error}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[#D9381E] tabular-nums">
                        {u.stage === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#1F6E43]" />
                        ) : (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>{u.stage} ({u.progress}%)</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = heroPrompt.trim();
                if (!q || authStatus !== 'ready') return;
                setHeroPrompt('');
                setPendingAutoSubmit({ text: q, key: Date.now() });
                setViewMode('split');
              }}
              className="flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white border border-[#E6E2D8] rounded-xl px-3 py-2.5 focus-within:border-[#141413] transition-colors"
            >
              <button
                type="button"
                onClick={() => heroFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3F0E8] hover:bg-[#E6E2D8] text-xs font-semibold text-[#141413] transition-colors shrink-0 self-start sm:self-auto"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attach</span>
              </button>
              <input
                type="text"
                value={heroPrompt}
                onChange={(e) => setHeroPrompt(e.target.value)}
                placeholder="Ask anything about your documents..."
                className="flex-1 bg-transparent text-sm text-[#141413] placeholder:text-[#57534E]/70 focus:outline-none px-1 py-1"
              />
              <button
                type="submit"
                disabled={!heroPrompt.trim() || authStatus !== 'ready'}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D9381E] hover:bg-[#B82E18] disabled:opacity-45 text-white text-xs font-semibold transition-colors shrink-0"
              >
                <span>Ask Doc</span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="pt-3 pb-1 flex flex-wrap items-center justify-center gap-2 text-xs text-[#57534E]">
              <UploadCloud className="w-4 h-4" />
              <span>Drop your documents here or</span>
              <button
                type="button"
                onClick={() => heroFileInputRef.current?.click()}
                className="underline font-semibold text-[#141413] hover:text-[#D9381E]"
              >
                browse files
              </button>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <h2 className="text-xl font-display font-semibold text-[#141413] tracking-tight">Explore with Ask Doc</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
              <Link href="/workspace/compare" className="editorial-card p-4 flex flex-col justify-between gap-3 hover:border-[#141413]/40 transition-all group">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-[#D9381E] flex items-center justify-center shrink-0">
                      <GitCompareArrows className="w-4 h-4" />
                    </span>
                    <span className="text-base font-display font-semibold text-[#141413]">Compare Documents</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] space-y-2">
                    <div className="text-[11px] font-medium text-[#57534E]">&harr; v3 vs v4 Draft</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2 rounded-lg bg-white border border-[#E6E2D8] space-y-1.5">
                        <div className="h-1.5 w-3/4 rounded bg-[#E6E2D8]" />
                        <div className="h-2 w-full rounded bg-[#F5C6BE]" />
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#E6E2D8] space-y-1.5">
                        <div className="h-1.5 w-3/4 rounded bg-[#E6E2D8]" />
                        <div className="h-2 w-full rounded bg-[#D9381E]" />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="text-xs font-semibold text-[#D9381E] inline-flex items-center gap-1.5">
                  <span>Explore comparison</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>

              <Link href="/workspace/summarize-translate?mode=translate" className="editorial-card p-4 flex flex-col justify-between gap-3 hover:border-[#141413]/40 transition-all group">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#EFF4F8] border border-[#C5D4E3] text-[#3B5978] flex items-center justify-center shrink-0">
                      <Languages className="w-4 h-4" />
                    </span>
                    <span className="text-base font-display font-semibold text-[#141413]">Translate Documents</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                      <span>Layout Preserved</span>
                      <span className="inline-flex items-center gap-1 font-mono font-bold">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#E6E2D8] text-[#141413]">EN</span>
                        <span>&harr;</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#141413] text-white">DE</span>
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-[#E6E2D8] flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#141413]">Vertraulich</span>
                      <span className="text-[#1F6E43] font-mono text-[10px]">100% matched</span>
                    </div>
                  </div>
                </div>
                <div className="text-xs font-semibold text-[#3B5978] inline-flex items-center gap-1.5">
                  <span>Explore translation</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>

              <Link href="/workspace/summarize-translate?mode=summarize" className="editorial-card p-4 flex flex-col justify-between gap-3 hover:border-[#141413]/40 transition-all group">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#FEF6EE] border border-[#F5D5B8] text-[#B45309] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <span className="text-base font-display font-semibold text-[#141413]">Summarize Documents</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] space-y-1.5 text-[11px] text-[#141413]">
                    <div className="text-[10px] font-mono text-[#57534E]">Read time: 2m</div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                      <span className="truncate">Grounded page-cited findings</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                      <span className="truncate">Empirical metrics &amp; risk flags</span>
                    </div>
                  </div>
                </div>
                <div className="text-xs font-semibold text-[#B45309] inline-flex items-center gap-1.5">
                  <span>Explore summarization</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="h-10 px-4 bg-[#F3F0E8] border-b border-[#E6E2D8] flex items-center justify-between text-xs shrink-0">
        <button
          type="button"
          onClick={() => setViewMode('hero')}
          className="inline-flex items-center gap-1.5 font-semibold text-[#141413] hover:text-[#D9381E]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Composer</span>
        </button>
        <div className="flex items-center gap-2 overflow-x-auto">
          {documents.slice(0, 4).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setActiveDocumentId(d.id)}
              className={`px-2.5 py-1 rounded-lg font-medium truncate max-w-[160px] ${
                activeDocumentId === d.id ? 'bg-[#141413] text-white' : 'bg-white border border-[#E6E2D8] text-[#57534E]'
              }`}
            >
              {d.title}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0">
        <DocumentViewer
          documentId={activeDocumentId}
          targetPage={targetPage}
          highlightedCitation={highlightedCitation}
          onClearCitation={() => setHighlightedCitation(null)}
        />
        <InteractivePanel
          activeDocumentId={activeDocumentId}
          pendingAutoSubmit={pendingAutoSubmit}
          onSelectCitation={(cit) => {
            if (cit.documentId) setActiveDocumentId(cit.documentId);
            setTargetPage(cit.page);
            setHighlightedCitation(cit);
          }}
          onUploadFiles={handleUploadFiles}
        />
      </div>
    </div>
  );
};
