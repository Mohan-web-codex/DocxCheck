'use client';

import React, { useRef, useEffect, useState } from 'react';
import { FileText, UploadCloud, ShieldCheck, ChevronLeft, ChevronRight, BookmarkCheck, X } from 'lucide-react';
import { useTextSelection } from '../../hooks/useTextSelection';
import { FloatingActionMenu } from './FloatingActionMenu';
import { DocumentRecord, VerifiedCitation } from '@/lib/api';

interface DocumentViewerProps {
  documents: DocumentRecord[];
  activeDocumentId: string | null;
  onSelectDocument: (docId: string) => void;
  localPreviewUrl?: string;
  targetPage?: number | null;
  highlightedCitation?: VerifiedCitation | null;
  onClearHighlight?: () => void;
  onUploadFiles?: (files: FileList) => void;
  onActionSummarize: (text: string) => void;
  onActionTranslate: (text: string) => void;
  onActionAskAi: (text: string) => void;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  documents,
  activeDocumentId,
  onSelectDocument,
  localPreviewUrl,
  targetPage,
  highlightedCitation,
  onClearHighlight,
  onUploadFiles,
  onActionSummarize,
  onActionTranslate,
  onActionAskAi,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const { selection, clearSelection } = useTextSelection(containerRef);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const activeDoc = documents.find((d) => d.id === activeDocumentId) || documents[0] || null;
  const pages = activeDoc?.currentVersion?.extractedPages || [];
  const totalPages = activeDoc?.currentVersion?.pageCount || pages.length || 1;

  useEffect(() => {
    if (targetPage && targetPage >= 1) {
      setCurrentPage(targetPage);
      const targetEl = pageRefs.current[targetPage];
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [targetPage, activeDoc?.id]);

  return (
    <div
      className={`relative flex-1 h-full bg-surface-subtle border-r border-border-default flex flex-col overflow-hidden transition-colors ${
        isDragging ? 'ring-2 ring-inset ring-primary bg-primary-soft/20' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length && onUploadFiles) {
          onUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Document Tabs Strip */}
      {documents.length > 0 && (
        <div className="bg-surface border-b border-border-subtle px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {documents.map((doc) => {
            const isSelected = doc.id === activeDoc?.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => onSelectDocument(doc.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  isSelected
                    ? 'bg-primary text-white shadow-xs'
                    : 'bg-surface-subtle text-text-muted hover:text-text-main'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[140px] truncate">{doc.title}</span>
              </button>
            );
          })}
          {onUploadFiles && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="ml-auto px-2.5 py-1 rounded-lg text-xs font-medium text-primary hover:bg-primary-soft border border-primary/20 whitespace-nowrap"
            >
              + Add File
            </button>
          )}
        </div>
      )}

      {/* Viewer Header */}
      <div className="h-12 bg-surface border-b border-border-default px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-primary shrink-0" />
          <span className="text-xs font-heading font-semibold text-text-main truncate max-w-[240px]">
            {activeDoc ? activeDoc.title : 'No Document Loaded'}
          </span>
          {activeDoc && (
            <span className="text-[11px] px-2 py-0.5 bg-surface-subtle text-text-muted rounded-md font-mono tabular-nums border border-border-subtle">
              Page {currentPage} / {totalPages}
            </span>
          )}
        </div>

        {activeDoc && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => {
                const next = Math.max(1, currentPage - 1);
                setCurrentPage(next);
                pageRefs.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="p-1.5 text-text-muted hover:text-text-main hover:bg-surface-subtle rounded disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => {
                const next = Math.min(totalPages, currentPage + 1);
                setCurrentPage(next);
                pageRefs.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="p-1.5 text-text-muted hover:text-text-main hover:bg-surface-subtle rounded disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Active Citation Highlight Banner */}
      {highlightedCitation && (
        <div className="bg-violet/10 border-b border-violet/30 px-4 py-2.5 flex items-start justify-between gap-2 text-xs shrink-0">
          <div className="flex items-start gap-2 min-w-0">
            <BookmarkCheck className="w-4 h-4 text-info shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold text-text-main">
                Citation [{highlightedCitation.index}] · Page {highlightedCitation.page}
                {highlightedCitation.section ? ` · ${highlightedCitation.section}` : ''}
              </div>
              <p className="text-[11px] text-text-muted line-clamp-2 mt-0.5 italic">
                &ldquo;{highlightedCitation.excerpt}&rdquo;
              </p>
            </div>
          </div>
          {onClearHighlight && (
            <button
              type="button"
              onClick={onClearHighlight}
              className="p-1 text-text-muted hover:text-text-main rounded"
              aria-label="Dismiss citation highlight"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Document Viewport */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto p-4 flex flex-col items-center relative select-text space-y-4"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length && onUploadFiles) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {pages.length > 0 ? (
          <div className="w-full max-w-2xl space-y-4 pb-8">
            {pages.map((p) => {
              const isHighlightedPage = highlightedCitation?.page === p.pageNumber;
              return (
                <div
                  key={p.id || p.pageNumber}
                  ref={(el) => {
                    pageRefs.current[p.pageNumber] = el;
                  }}
                  className={`bg-surface rounded-xl border p-6 shadow-xs transition-all ${
                    isHighlightedPage
                      ? 'border-violet ring-2 ring-violet/30'
                      : 'border-border-default'
                  }`}
                >
                  <div className="flex items-center justify-between pb-3 mb-3 border-b border-border-subtle text-[11px] font-mono text-text-muted">
                    <span>PAGE {p.pageNumber}</span>
                    <span>{p.charCount || p.rawText?.length || 0} chars</span>
                  </div>
                  <div className="text-xs leading-relaxed text-text-main whitespace-pre-wrap font-sans">
                    {p.rawText || '(Empty page)'}
                  </div>
                </div>
              );
            })}
          </div>
        ) : localPreviewUrl ? (
          <iframe
            src={`${localPreviewUrl}#page=${currentPage}&toolbar=0`}
            className="w-full h-full bg-white rounded-xl shadow-sm border border-border-default min-h-[540px]"
            title={activeDoc?.title || 'Document Preview'}
          />
        ) : activeDoc ? (
          <div className="m-auto text-center p-8 bg-surface border border-border-default rounded-[22px] max-w-sm shadow-xs space-y-2">
            <FileText className="w-10 h-10 text-primary mx-auto opacity-80" />
            <div className="text-sm font-heading font-semibold text-text-main">
              {activeDoc.title}
            </div>
            <p className="text-xs text-text-muted">
              Extracted text pages are not yet populated or extraction is in progress.
            </p>
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className="m-auto text-center p-8 border-2 border-dashed border-border-default hover:border-primary/60 rounded-[22px] max-w-md bg-surface cursor-pointer transition-colors space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="text-sm font-heading font-semibold text-text-main">
              Drop PDF, DOCX, or TXT files here
            </div>
            <p className="text-xs text-text-muted">
              Upload one or multiple files into your isolated workspace to unlock grounded Ask Doc Q&amp;A, AI Signals, and Source Trace.
            </p>
          </div>
        )}

        <FloatingActionMenu
          selectedText={selection.text}
          x={selection.x}
          y={selection.y}
          isVisible={selection.isVisible}
          onSummarize={onActionSummarize}
          onTranslate={onActionTranslate}
          onAskAi={onActionAskAi}
          onDismiss={clearSelection}
        />
      </div>

      {/* Footer Notice */}
      <div className="h-7 bg-surface border-t border-border-default px-4 flex items-center justify-between text-[11px] text-text-muted shrink-0">
        <span className="flex items-center gap-1.5 text-success font-medium">
          <ShieldCheck className="w-3.5 h-3.5" /> Tenant-Isolated Private Bucket
        </span>
        <span className="font-mono text-[10px]">Immutable Originals</span>
      </div>
    </div>
  );
};
