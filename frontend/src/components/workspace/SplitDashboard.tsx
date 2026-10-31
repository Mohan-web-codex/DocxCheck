'use client';

import React, { useState } from 'react';
import { DocumentViewer } from './DocumentViewer';
import { InteractivePanel } from './InteractivePanel';

interface SplitDashboardProps {
  initialFileUrl?: string;
  initialFileName?: string;
  initialPageCount?: number;
}

export const SplitDashboard: React.FC<SplitDashboardProps> = ({
  initialFileUrl,
  initialFileName = 'Uploaded_Document.pdf',
  initialPageCount = 3,
}) => {
  const [highlightedPrompt, setHighlightedPrompt] = useState<string>('');

  const handleActionSummarize = (text: string) => {
    setHighlightedPrompt(`Please summarize this excerpt:\n"${text}"`);
  };

  const handleActionTranslate = (text: string) => {
    setHighlightedPrompt(text);
  };

  const handleActionAskAi = (text: string) => {
    setHighlightedPrompt(`Explain the significance of this excerpt:\n"${text}"`);
  };

  return (
    <div className="flex-1 w-full h-[calc(100vh-64px)] flex overflow-hidden">
      {/* Left Pane: Persistent Document Viewer */}
      <DocumentViewer
        fileUrl={initialFileUrl}
        fileName={initialFileName}
        pageCount={initialPageCount}
        onActionSummarize={handleActionSummarize}
        onActionTranslate={handleActionTranslate}
        onActionAskAi={handleActionAskAi}
      />

      {/* Right Pane: Interactive Chat & Fast Tool Panel */}
      <InteractivePanel initialPrompt={highlightedPrompt} />
    </div>
  );
};

