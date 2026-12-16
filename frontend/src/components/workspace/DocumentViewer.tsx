'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookmarkCheck, FileText, Loader2, X } from 'lucide-react';
import { api, ExtractedPage, DocumentRecord, VerifiedCitation } from '@/lib/api';

interface DocumentViewerProps {
  documentId: string | null;
  targetPage: number | null;
  highlightedCitation: VerifiedCitation | null;
  onClearCitation?: () => void;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  documentId,
  targetPage,
  highlightedCitation,
  onClearCitation,
}) => {
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!documentId) {
      setDoc(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    api.documents
      .get(documentId)
      .then((res) => {
        if (active) setDoc(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load document');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  useEffect(() => {
    if (targetPage && pageRefs.current[targetPage]) {
      pageRefs.current[targetPage]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [targetPage, doc]);

  const pages: ExtractedPage[] = doc?.currentVersion?.extractedPages || [];

  return (
    <div className="h-full flex flex-col bg-[#FBF9F5] border-r border-[#E6E2D8]">
      <div className="h-12 px-4 bg-white border-b border-[#E6E2D8] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-[#D9381E] shrink-0" />
          <span className="text-xs font-heading font-bold text-[#141413] truncate">
            {doc?.title || 'Document Reader'}
          </span>
        </div>
        {pages.length > 0 && (
          <span className="text-[11px] font-mono text-[#57534E] tabular-nums shrink-0">
            {pages.length} {pages.length === 1 ? 'page' : 'pages'}
          </span>
        )}
      </div>

      {highlightedCitation && (
        <div className="bg-[#EFF4F8] border-b border-[#C5D4E3] px-4 py-2.5 flex items-start justify-between gap-2 text-xs shrink-0">
          <div className="flex items-start gap-2 min-w-0">
            <BookmarkCheck className="w-4 h-4 text-[#3B5978] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold text-[#141413]">
                Citation [{highlightedCitation.index}] &middot; Page {highlightedCitation.page}
              </div>
              <p className="text-[11px] text-[#57534E] line-clamp-2 italic">&ldquo;{highlightedCitation.excerpt}&rdquo;</p>
            </div>
          </div>
          {onClearCitation && (
            <button type="button" onClick={onClearCitation} className="p-1 text-[#57534E] hover:text-[#141413]">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {loading && (
          <div className="flex items-center justify-center py-12 text-xs text-[#57534E] gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#D9381E]" />
            <span>Loading extracted pages...</span>
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E]">{error}</div>
        )}
        {!loading && !error && pages.length === 0 && (
          <div className="p-8 rounded-2xl bg-white border border-[#E6E2D8] text-center text-xs text-[#57534E]">
            Upload or select an indexed document to inspect extracted pages and jump to citations.
          </div>
        )}
        {pages.map((p) => {
          const isHighlighted = targetPage === p.pageNumber;
          return (
            <div
              key={p.pageNumber}
              ref={(el) => {
                pageRefs.current[p.pageNumber] = el;
              }}
              className={`bg-white rounded-2xl border p-5 transition-colors ${
                isHighlighted ? 'border-[#3B5978] ring-2 ring-[#3B5978]/20' : 'border-[#E6E2D8]'
              }`}
            >
              <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#ECE9E0] text-[11px] font-mono text-[#57534E] tabular-nums">
                <span>PAGE {p.pageNumber}</span>
                <span>{p.charCount || p.rawText?.length || 0} chars</span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-[#141413] leading-relaxed">
                {p.rawText || '[No extractable text on this page]'}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
};
