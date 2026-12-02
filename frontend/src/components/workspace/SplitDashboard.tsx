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
      <div className="flex-1 w-full hero-peach-glow px-6 py-10 lg:py-14 flex flex-col items-center">
        <div className="w-full max-w-4xl mx-auto space-y-10">
          {/* Editorial Prompt Hero */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="text-center space-y-3"
          >
            <h1 className="text-3xl sm:text-5xl font-heading font-bold tracking-tight text-[#1B1B1B]">
              Ask your documents <span className="text-[#FF5A45]">anything.</span>
            </h1>
            {documents.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] hover:border-[#FF5A45] transition-colors shadow-2xs"
                >
                  <span>Open Split Document Reader ({documents.length} indexed)</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </motion.div>

          {/* Unified Prompt Composer + Dropzone Card */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.06 }}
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
            className={`editorial-card p-3 sm:p-4 max-w-2xl mx-auto transition-all ${
              isDraggingHero ? 'ring-2 ring-[#FF5A45] border-[#FF5A45]' : ''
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

            {/* Attached Document Chips Strip (Aqua/Mint soft tint matching Figma) */}
            {visibleChips.length > 0 && (
              <div className="px-3 py-2.5 rounded-2xl bg-[#E3F3F7]/75 border border-[#C6E5EE] mb-3 flex flex-wrap items-center gap-2">
                {visibleChips.map((doc) => (
                  <div
                    key={doc.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#D4E9EF] text-xs font-medium text-[#1B1B1B] shadow-2xs"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#FF5A45] shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDocumentId(doc.id);
                        setViewMode('split');
                      }}
                      className="truncate max-w-[200px] hover:text-[#FF5A45] transition-colors"
                    >
                      {doc.title}
                    </button>
                    <span className="text-[11px] text-[#5C5B56] tabular-nums">
                      ({doc.currentVersion?.pageCount || 1} pgs)
                    </span>
                    <button
                      type="button"
                      onClick={() => setExcludedChipIds((prev) => [...prev, doc.id])}
                      aria-label={`Hide ${doc.title}`}
                      className="text-[#7A7870] hover:text-[#1B1B1B] ml-0.5"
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
                    className="px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold text-[#1B1B1B] truncate">{u.name}</span>
                    {u.error ? (
                      <span className="text-[#C63623]">{u.error}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[#FF5A45]">
                        {u.stage === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#1F7A54]" />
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
              className="flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white border border-[#E6E4DF] rounded-2xl px-3 py-2.5 shadow-2xs"
            >
              <button
                type="button"
                onClick={() => heroFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F0EFEB] hover:bg-[#ECEAE2] text-xs font-semibold text-[#1B1B1B] transition-colors shrink-0 self-start sm:self-auto"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attach</span>
              </button>

              <input
                type="text"
                value={heroPrompt}
                onChange={(e) => setHeroPrompt(e.target.value)}
                placeholder="Ask anything about your documents..."
                className="flex-1 bg-transparent text-sm text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none px-1 py-1"
              />

              <button
                type="submit"
                disabled={!heroPrompt.trim() || authStatus !== 'ready'}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF5A45] hover:bg-[#E54D35] disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition-colors shrink-0"
              >
                <span>Ask Doc</span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Dropzone Footer inside Composer Card */}
            <div className="pt-3 pb-1 flex flex-wrap items-center justify-center gap-2 text-xs text-[#5C5B56]">
              <UploadCloud className="w-4 h-4 text-[#5C5B56]" />
              <span>Drop your documents here or</span>
              <button
                type="button"
                onClick={() => heroFileInputRef.current?.click()}
                className="underline font-semibold text-[#1B1B1B] hover:text-[#FF5A45]"
              >
                browse files
              </button>
              <span className="text-[11px] text-[#7A7870] tabular-nums">
                ({quotas?.remaining?.uploads ?? '-'} / {quotas?.policy?.maxUploadsPerDay ?? 3} uploads left today)
              </span>
            </div>
          </motion.div>

          {/* Explore with Ask Doc — 3 Feature Cards matching Html -> Body.png */}
          <div className="space-y-4 pt-2">
            <h2 className="text-[18px] font-heading font-bold text-[#1B1B1B] tracking-tight">
              Explore with Ask Doc
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Card 1: Compare */}
              <Link
                href="/workspace/compare"
                className="relative overflow-hidden editorial-card p-5 flex flex-col justify-between gap-4 hover:-translate-y-1 hover:shadow-editorial-hover transition-all group"
              >
                <span className="pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full bg-[#FFE5DB]/55" />
                <div className="relative space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#FFF0ED] border border-[#FF5A45]/15 text-[#FF5A45] flex items-center justify-center shrink-0">
                      <GitCompareArrows className="w-4 h-4" />
                    </span>
                    <span className="text-[15px] font-heading font-bold text-[#1B1B1B]">
                      Compare Documents
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#F6F5F0] border border-[#ECEAE2] space-y-2.5">
                    <div className="text-[11px] font-medium text-[#5C5B56] flex items-center gap-1.5">
                      <span className="font-mono text-[#7A7870]">⇄</span>
                      <span>v3 vs v4 Draft</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2 rounded-xl bg-white border border-[#ECEAE2] space-y-1.5">
                        <div className="h-1.5 w-3/4 rounded bg-[#E6E4DF]" />
                        <div className="h-2 w-full rounded bg-[#FF5A45]/25" />
                        <div className="h-1.5 w-2/3 rounded bg-[#E6E4DF]" />
                      </div>
                      <div className="p-2 rounded-xl bg-white border border-[#ECEAE2] space-y-1.5">
                        <div className="h-1.5 w-3/4 rounded bg-[#E6E4DF]" />
                        <div className="h-2 w-full rounded bg-[#D9381E]" />
                        <div className="h-1.5 w-1/2 rounded bg-[#E6E4DF]" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="relative text-xs font-semibold text-[#C63623] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                  <span>Explore comparison</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>

              {/* Card 2: Translate */}
              <Link
                href="/workspace/summarize-translate?mode=translate"
                className="relative overflow-hidden editorial-card p-5 flex flex-col justify-between gap-4 hover:-translate-y-1 hover:shadow-editorial-hover transition-all group"
              >
                <span className="pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full bg-[#ECEAE2]/65" />
                <div className="relative space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#EAE8E1] text-[#1B1B1B] flex items-center justify-center shrink-0">
                      <Languages className="w-4 h-4" />
                    </span>
                    <span className="text-[15px] font-heading font-bold text-[#1B1B1B]">
                      Translate Documents
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#F6F5F0] border border-[#ECEAE2] space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-[#5C5B56]">
                      <span>Layout Preserved</span>
                      <span className="inline-flex items-center gap-1 font-mono font-bold">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#E6E4DF] text-[#1B1B1B]">EN</span>
                        <span>⇄</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#1B1B1B] text-white">DE</span>
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-[#ECEAE2] space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#1B1B1B]">Confidentiality Clause</span>
                        <span className="text-[#1F7A54] font-mono text-[10px]">100% matched</span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-[#ECEAE2]" />
                    </div>
                  </div>
                </div>

                <div className="relative text-xs font-semibold text-[#1B1B1B] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                  <span>Explore translation</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>

              {/* Card 3: Summarize */}
              <Link
                href="/workspace/summarize-translate?mode=summarize"
                className="relative overflow-hidden editorial-card p-5 flex flex-col justify-between gap-4 hover:-translate-y-1 hover:shadow-editorial-hover transition-all group"
              >
                <span className="pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full bg-[#FEF2E2]/70" />
                <div className="relative space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#FDE8D2] text-[#D97706] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <span className="text-[15px] font-heading font-bold text-[#1B1B1B]">
                      Summarize Documents
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#F6F5F0] border border-[#ECEAE2] space-y-2 text-[11px] text-[#1B1B1B]">
                    <div className="text-[#5C5B56] font-medium">Read time: 2m</div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                      <span className="truncate">Grounded page-cited findings</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                      <span className="truncate">Extracted key metrics table</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                      <span className="truncate">Multi-doc cross synthesis</span>
                    </div>
                  </div>
                </div>

                <div className="relative text-xs font-semibold text-[#D97706] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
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
    <div className="flex-1 w-full lg:h-[calc(100vh-64px)] flex flex-col lg:flex-row overflow-hidden">
      {/* Mobile Split Switcher (< lg) */}
      <div className="lg:hidden px-4 py-2 bg-[#FAF9F5] border-b border-[#E6E4DF] flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`flex-1 py-1.5 px-3 rounded-full text-xs font-semibold transition-colors ${
            mobilePane === 'chat' ? 'bg-[#1B1B1B] text-white' : 'bg-[#F0EFEB] text-[#5C5B56]'
          }`}
        >
          Chat &amp; Inspector
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('document')}
          className={`flex-1 py-1.5 px-3 rounded-full text-xs font-semibold transition-colors ${
            mobilePane === 'document' ? 'bg-[#1B1B1B] text-white' : 'bg-[#F0EFEB] text-[#5C5B56]'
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

      <div className={`${mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'} min-h-0`}>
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
