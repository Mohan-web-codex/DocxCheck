'use client';

import React, { useRef } from 'react';
import { FileText, ZoomIn, ZoomOut, Maximize2, ShieldCheck } from 'lucide-react';
import { useTextSelection } from '../../hooks/useTextSelection';
import { FloatingActionMenu } from './FloatingActionMenu';

interface DocumentViewerProps {
  fileUrl?: string;
  fileName?: string;
  pageCount?: number;
  onActionSummarize: (text: string) => void;
  onActionTranslate: (text: string) => void;
  onActionAskAi: (text: string) => void;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  fileUrl,
  fileName = 'Document.pdf',
  pageCount = 1,
  onActionSummarize,
  onActionTranslate,
  onActionAskAi,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { selection, clearSelection } = useTextSelection(containerRef);

  return (
    <div className="relative flex-1 h-full bg-surface-subtle border-r border-border-default flex flex-col overflow-hidden">
      {/* Viewer Header */}
      <div className="h-12 bg-surface border-b border-border-default px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 truncate">
          <FileText className="w-4 h-4 text-primary shrink-0" />
          <span className="text-xs font-semibold text-text-main truncate max-w-[220px]">
            {fileName}
          </span>
          <span className="text-[10px] px-2 py-0.5 bg-surface-subtle text-text-muted rounded font-mono border border-border-subtle">
            {pageCount} / 5 pages
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="p-1.5 text-text-muted hover:text-text-main hover:bg-surface-subtle rounded transition-colors"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            className="p-1.5 text-text-muted hover:text-text-main hover:bg-surface-subtle rounded transition-colors"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Persistent PDF Canvas / Frame */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto p-4 flex items-start justify-center relative select-text"
      >
        {fileUrl ? (
          <iframe
            src={`${fileUrl}#toolbar=0`}
            className="w-full h-full bg-white rounded-md shadow-sm border border-border-default min-h-[600px]"
            title={fileName}
          />
        ) : (
          <div className="m-auto text-center p-8 border-2 border-dashed border-border-default rounded-xl max-w-sm">
            <FileText className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-50" />
            <div className="text-xs font-medium text-text-main">No document selected</div>
            <div className="text-[11px] text-text-muted mt-1">
              Upload a PDF (&le; 5 pages) or select a demo document from the landing page.
            </div>
          </div>
        )}

        {/* Floating Contextual Action Menu upon selection */}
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

      {/* Free Tier Notice Banner */}
      <div className="h-7 bg-surface border-t border-border-default px-4 flex items-center justify-between text-[11px] text-text-muted">
        <span className="flex items-center gap-1 text-emerald-600 font-medium">
          <ShieldCheck className="w-3 h-3" /> Stateless Session Verified
        </span>
        <span className="font-mono text-[10px]">Zero Storage Retention</span>
      </div>
    </div>
  );
};

