'use client';

import React, { useState, useEffect } from 'react';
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
  const { documents, refreshDocuments, refreshQuotas } = useWorkspace();
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(initialDocId);
  const [highlightedPrompt, setHighlightedPrompt] = useState<string>('');
  const [targetPage, setTargetPage] = useState<number | null>(null);
  const [highlightedCitation, setHighlightedCitation] = useState<VerifiedCitation | null>(null);
  const [uploadStates, setUploadStates] = useState<
    Array<{ name: string; progress: number; stage: string; error?: string }>
  >([]);

  useEffect(() => {
    if (initialDocId) {
      setActiveDocumentId(initialDocId);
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

        // Poll job status until completion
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
  };

  return (
    <div className="flex-1 w-full h-[calc(100vh-68px)] flex flex-col md:flex-row overflow-hidden">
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
        onActionSummarize={(text) => setHighlightedPrompt(`Summarize this excerpt with citations:\n"${text}"`)}
        onActionTranslate={(text) => setHighlightedPrompt(`Translate and explain this excerpt:\n"${text}"`)}
        onActionAskAi={(text) => setHighlightedPrompt(`Explain this passage in context:\n"${text}"`)}
      />

      <InteractivePanel
        initialPrompt={highlightedPrompt}
        activeDocumentId={activeDocumentId}
        onSelectCitation={handleSelectCitation}
        onUploadFiles={handleUploadFiles}
        uploadStates={uploadStates}
      />
    </div>
  );
};
