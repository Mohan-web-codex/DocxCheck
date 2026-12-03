'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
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
  initialFileUrl?: string;
  initialDocId?: string | null;
}

export const SplitDashboard: React.FC<SplitDashboardProps> = ({
  initialFileUrl,
  initialDocId = null,
}) => {
  const { documents, quotas, authStatus, refreshDocuments, refreshQuotas } = useWorkspace();

  const [viewMode, setViewMode] = useState<'hero' | 'split'>(initialDocId ? 'split' : 'hero');
  const [mobilePane, setMobilePane] = useState<'chat' | 'document'>('chat');
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(initialDocId);
  const [highlightedPrompt, setHighlightedPrompt] = useState<string>('');
  const [heroPrompt, setHeroPrompt] = useState<string>('');
  const [excludedChipIds, setExcludedChipIds] = useState<string[]>([]);
  const [pendingAutoSubmit, setPendingAutoSubmit] = useState<{ text: string; key: number } | null>(null);
  const [targetPage, setTargetPage] = useState<number | null>(null);
  const [highlightedCitation, setHighlightedCitation] = useState<VerifiedCitation | null>(null);
  const [isDraggingHero, setIsDraggingHero] = useState<boolean>(false);
  const [uploadStates, setUploadStates] = useState<
    Array<{ name: string; progress: number; stage: string; error?: string }>
  >([]);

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

    const initialStatuses = files.map((f) => ({ name: f.name, progress: 5, stage: 'uploading' }));
    setUploadStates(initialStatuses);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const res = await api.documents.uploadFile(file, (pct) => {
          setUploadStates((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, progress: pct, stage: pct < 100 ? 'uploading' : 'queued' } : item
            )
          );
        });

        setUploadStates((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, progress: 100, stage: 'processing (queued)' } : item
          )
        );

        const finalJob = await api.jobs.pollUntilComplete(res.job.id, 800, 45, (job) => {
          setUploadStates((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, stage: `processing (${job.stage || job.status})` } : item
            )
          );
        });

        if (finalJob.status === 'failed') {
          throw new Error(finalJob.errorMessage || 'Document processing failed.');
        }

        setUploadStates((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, stage: 'completed' } : item
          )
        );

        await refreshDocuments();
        await refreshQuotas();
        setActiveDocumentId(res.document.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        setUploadStates((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, error: msg, stage: 'failed' } : item
          )
        );
      }
    }

    setTimeout(() => {
      setUploadStates((prev) => prev.filter((item) => Boolean(item.error)));
    }, 3500);
  };

  const handleSelectCitation = (citation: VerifiedCitation) => {
    if (citation.documentId) setActiveDocumentId(citation.documentId);
    setTargetPage(citation.page);
    setHighlightedCitation(citation);
    setViewMode('split');
    setMobilePane('document');
  };

  const handleHeroSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = heroPrompt.trim();
    if (!q || authStatus !== 'ready') return;
    setHeroPrompt('');
    setPendingAutoSubmit({ text: q, key: Date.now() });
    setViewMode('split');
  };

  const visibleChips = documents.filter((d) => !excludedChipIds.includes(d.id));

  if (viewMode === 'hero') {
    return (
      <div className="flex-1 w-full bg-[#FAF9F5] px-4 sm:px-6 py-8 lg:py-12 flex flex-col items-center">
        <div className="w-full max-w-4xl mx-auto space-y-8">
          {/* Editorial Prompt Hero */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="text-center space-y-3"
          >
            <h1 className="text-3xl sm:text-5xl font-display font-semibold tracking-tight text-[#171614]">
              Ask your documents <span className="text-[#C93B26] italic font-normal">anything.</span>
            </h1>
            <p className="text-sm text-[#525049] max-w-xl mx-auto">
              Every answer verifies uploaded sources first, cites exact pages &amp; sections, and refuses clearly when evidence is absent.
            </p>
            {documents.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E2DFD6] text-xs font-semibold text-[#171614] hover:border-[#C93B26] transition-colors"
                >
                  <PanelLeft className="w-3.5 h-3.5 text-[#C93B26]" />
                  <span>Open Split Reader ({documents.length} indexed)</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </motion.div>

          {/* Unified Prompt Composer + Dropzone Card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.04 }}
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
              isDraggingHero ? 'ring-2 ring-[#C93B26] border-[#C93B26]' : ''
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

            {/* Attached Document Chips Strip */}
            {visibleChips.length > 0 && (
              <div className="px-3 py-2.5 rounded-xl bg-[#F4F2EC] border border-[#E2DFD6] mb-3 flex flex-wrap items-center gap-2">
                {visibleChips.map((doc) => (
                  <div
                    key={doc.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E2DFD6] text-xs font-medium text-[#171614]"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#C93B26] shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDocumentId(doc.id);
                        setViewMode('split');
                      }}
                      className="truncate max-w-[200px] hover:text-[#C93B26] transition-colors"
                    >
                      {doc.title}
                    </button>
                    <span className="text-[11px] text-[#525049] font-mono tabular-nums">
                      ({doc.currentVersion?.pageCount || 1} pgs)
                    </span>
                    <button
                      type="button"
                      onClick={() => setExcludedChipIds((prev) => [...prev, doc.id])}
                      aria-label={`Hide ${doc.title}`}
                      className="text-[#525049] hover:text-[#171614] ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Live Upload Progress Strip */}
            {uploadStates.length > 0 && (
              <div className="mb-3 space-y-1.5">
                {uploadStates.map((u, idx) => (
                  <div
                    key={idx}
                    className="px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E2DFD6] flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold text-[#171614] truncate">{u.name}</span>
                    {u.error ? (
                      <span className="text-[#C93B26]">{u.error}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[#C93B26] tabular-nums">
                        {u.stage === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#1A6B4A]" />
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

            {/* Composer Input Bar */}
            <form
              onSubmit={handleHeroSubmit}
              className="flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white border border-[#E2DFD6] rounded-xl px-3 py-2.5 focus-within:border-[#171614] transition-colors"
            >
              <button
                type="button"
                onClick={() => heroFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFECE4] hover:bg-[#E5E1D6] text-xs font-semibold text-[#171614] transition-colors shrink-0 self-start sm:self-auto"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attach</span>
              </button>

              <input
                type="text"
                value={heroPrompt}
                onChange={(e) => setHeroPrompt(e.target.value)}
                placeholder="Ask anything about your documents..."
                className="flex-1 bg-transparent text-sm text-[#171614] placeholder:text-[#525049]/70 focus:outline-none px-1 py-1"
              />

              <button
                type="submit"
                disabled={!heroPrompt.trim() || authStatus !== 'ready'}
                title={!heroPrompt.trim() ? 'Type a question first' : 'Ask Doc'}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#C93B26] hover:bg-[#A92E1C] disabled:opacity-45 text-white text-xs font-semibold transition-colors shrink-0"
              >
                <span>Ask Doc</span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Dropzone Footer inside Composer Card */}
            <div className="pt-3 pb-1 flex flex-wrap items-center justify-center gap-2 text-xs text-[#525049]">
              <UploadCloud className="w-4 h-4 text-[#525049]" />
              <span>Drop PDF, DOCX, XLSX, TXT, or scans here or</span>
              <button
                type="button"
                onClick={() => heroFileInputRef.current?.click()}
                className="underline font-semibold text-[#171614] hover:text-[#C93B26]"
              >
                browse files
              </button>
              <span className="text-[11px] font-mono text-[#525049] tabular-nums">
                ({quotas?.remaining?.uploads ?? '-'} / {quotas?.policy?.maxUploadsPerDay ?? 3} uploads left)
              </span>
            </div>
          </motion.div>

          {/* Explore with Ask Doc — 3 Crisp Action Cards */}
          <div className="space-y-4 pt-1">
            <h2 className="text-xl font-display font-semibold text-[#171614] tracking-tight">
              Explore with Ask Doc
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Card 1: Compare */}
              <Link
                href="/workspace/compare"
                className="editorial-card p-5 flex flex-col justify-between gap-4 hover:border-[#171614]/40 hover:-translate-y-0.5 transition-all group"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#FCEEED] border border-[#F5C2BA] text-[#C93B26] flex items-center justify-center shrink-0">
                      <GitCompareArrows className="w-4 h-4" />
                    </span>
                    <span className="text-base font-display font-semibold text-[#171614]">
                      Compare Documents
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F4F2EC] border border-[#E2DFD6] space-y-2">
                    <div className="text-[11px] font-medium text-[#525049] flex items-center gap-1.5">
                      <span className="font-mono text-[#525049]">&harr;</span>
                      <span>Exact, Semantic &amp; Version Diff</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2 rounded-lg bg-white border border-[#E2DFD6] space-y-1.5">
                        <div className="h-1.5 w-3/4 rounded bg-[#E2DFD6]" />
                        <div className="h-2 w-full rounded bg-[#F5C2BA]" />
                        <div className="h-1.5 w-2/3 rounded bg-[#E2DFD6]" />
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#E2DFD6] space-y-1.5">
                        <div className="h-1.5 w-3/4 rounded bg-[#E2DFD6]" />
                        <div className="h-2 w-full rounded bg-[#C93B26]" />
                        <div className="h-1.5 w-1/2 rounded bg-[#E2DFD6]" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-xs font-semibold text-[#C93B26] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                  <span>Explore comparison</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>

              {/* Card 2: Translate */}
              <Link
                href="/workspace/summarize-translate?mode=translate"
                className="editorial-card p-5 flex flex-col justify-between gap-4 hover:border-[#171614]/40 hover:-translate-y-0.5 transition-all group"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] flex items-center justify-center shrink-0">
                      <Languages className="w-4 h-4" />
                    </span>
                    <span className="text-base font-display font-semibold text-[#171614]">
                      Translate Documents
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F4F2EC] border border-[#E2DFD6] space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#525049]">
                      <span>Glossary &amp; Layout Preserved</span>
                      <span className="inline-flex items-center gap-1 font-mono font-bold">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#E2DFD6] text-[#171614]">EN</span>
                        <span>&harr;</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#171614] text-white">TA</span>
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-[#E2DFD6] space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#171614]">Confidentiality Clause</span>
                        <span className="text-[#1A6B4A] font-mono text-[10px]">100% matched</span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-[#E2DFD6]" />
                    </div>
                  </div>
                </div>

                <div className="text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                  <span>Explore translation</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>

              {/* Card 3: Summarize */}
              <Link
                href="/workspace/summarize-translate?mode=summarize"
                className="editorial-card p-5 flex flex-col justify-between gap-4 hover:border-[#171614]/40 hover:-translate-y-0.5 transition-all group"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#FDF6E9] border border-[#F0D29C] text-[#A15C07] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <span className="text-base font-display font-semibold text-[#171614]">
                      Summarize Documents
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F4F2EC] border border-[#E2DFD6] space-y-1.5 text-[11px] text-[#171614]">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1A6B4A] shrink-0" />
                      <span className="truncate">Grounded page-cited findings</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1A6B4A] shrink-0" />
                      <span className="truncate">Action items &amp; risk synthesis</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1A6B4A] shrink-0" />
                      <span className="truncate">1-click Summarize &rarr; Translate</span>
                    </div>
                  </div>
                </div>

                <div className="text-xs font-semibold text-[#A15C07] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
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
    <div className="flex-1 min-h-0 w-full flex flex-col lg:flex-row lg:overflow-hidden">
      {/* Mobile Split Switcher (< lg) */}
      <div className="lg:hidden px-4 py-2 bg-[#FAF9F5] border-b border-[#E2DFD6] flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`flex-1 py-1.5 px-3 rounded-full text-xs font-semibold transition-colors ${
            mobilePane === 'chat' ? 'bg-[#171614] text-white' : 'bg-[#EFECE4] text-[#525049]'
          }`}
        >
          Chat &amp; Inspector
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('document')}
          className={`flex-1 py-1.5 px-3 rounded-full text-xs font-semibold transition-colors ${
            mobilePane === 'document' ? 'bg-[#171614] text-white' : 'bg-[#EFECE4] text-[#525049]'
          }`}
        >
          Document Reader
        </button>
      </div>

      <div className={`${mobilePane === 'document' ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 min-h-0`}>
        <DocumentViewer
          documents={documents}
          activeDocumentId={activeDocumentId}
          onSelectDocument={(id) => {
            setActiveDocumentId(id);
            setTargetPage(1);
            setHighlightedCitation(null);
          }}
          localPreviewUrl={initialFileUrl}
          targetPage={targetPage}
          highlightedCitation={highlightedCitation}
          onClearHighlight={() => setHighlightedCitation(null)}
          onUploadFiles={handleUploadFiles}
          onActionSummarize={(text) => {
            setHighlightedPrompt(`Summarize this excerpt with citations:\n"${text}"`);
            setMobilePane('chat');
          }}
          onActionTranslate={(text) => {
            setHighlightedPrompt(`Translate and explain this excerpt:\n"${text}"`);
            setMobilePane('chat');
          }}
          onActionAskAi={(text) => {
            setHighlightedPrompt(`Explain this passage in context:\n"${text}"`);
            setMobilePane('chat');
          }}
        />
      </div>

      <div className={`${mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'} w-full lg:w-[440px] xl:w-[480px] shrink-0 min-h-0 border-l border-[#E2DFD6]`}>
        <InteractivePanel
          initialPrompt={highlightedPrompt}
          pendingAutoSubmit={pendingAutoSubmit}
          onBackToHero={() => setViewMode('hero')}
          activeDocumentId={activeDocumentId}
          onSelectCitation={handleSelectCitation}
          onUploadFiles={handleUploadFiles}
          uploadStates={uploadStates}
        />
      </div>
    </div>
  );
};
