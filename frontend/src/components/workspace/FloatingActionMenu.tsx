'use client';

import React from 'react';
import { Sparkles, Languages, FileText, Copy, Check } from 'lucide-react';

interface FloatingActionMenuProps {
  selectedText: string;
  x: number;
  y: number;
  isVisible: boolean;
  onSummarize: (text: string) => void;
  onTranslate: (text: string) => void;
  onAskAi: (text: string) => void;
  onDismiss: () => void;
}

export const FloatingActionMenu: React.FC<FloatingActionMenuProps> = ({
  selectedText,
  x,
  y,
  isVisible,
  onSummarize,
  onTranslate,
  onAskAi,
  onDismiss,
}) => {
  const [copied, setCopied] = React.useState(false);

  if (!isVisible || !selectedText) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(selectedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      style={{
        position: 'fixed',
        left: `${x}px`,
        top: `${y}px`,
        transform: 'translate(-50%, -100%)',
        zIndex: 50,
      }}
      className="bg-surface/95 backdrop-blur-md border border-border-default shadow-xl rounded-lg p-1.5 flex items-center gap-1 animate-in fade-in zoom-in-95 duration-150"
    >
      <button
        type="button"
        onClick={() => {
          onAskAi(selectedText);
          onDismiss();
        }}
        className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-text-main hover:bg-primary-soft hover:text-primary rounded transition-colors"
      >
        <Sparkles className="w-3.5 h-3.5 text-primary" />
        <span>Ask AI</span>
      </button>

      <div className="w-[1px] h-3.5 bg-border-default mx-0.5" />

      <button
        type="button"
        onClick={() => {
          onSummarize(selectedText);
          onDismiss();
        }}
        className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-text-main hover:bg-primary-soft hover:text-primary rounded transition-colors"
      >
        <FileText className="w-3.5 h-3.5 text-indigo-500" />
        <span>Summarize</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onTranslate(selectedText);
          onDismiss();
        }}
        className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-text-main hover:bg-primary-soft hover:text-primary rounded transition-colors"
      >
        <Languages className="w-3.5 h-3.5 text-emerald-500" />
        <span>Translate</span>
      </button>

      <div className="w-[1px] h-3.5 bg-border-default mx-0.5" />

      <button
        type="button"
        onClick={handleCopy}
        className="p-1 text-text-muted hover:text-text-main hover:bg-surface-subtle rounded transition-colors"
        title="Copy text"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-500" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
};

