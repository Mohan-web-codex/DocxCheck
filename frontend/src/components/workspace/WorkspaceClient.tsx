'use client';

import React, { useEffect, useState } from 'react';
import { SplitDashboard } from './SplitDashboard';

export const WorkspaceClient: React.FC = () => {
  const [fileUrl, setFileUrl] = useState<string>('');
  const [docId, setDocId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const docParam = params.get('doc');
      if (docParam) setDocId(docParam);

      const storedUrl = sessionStorage.getItem('doc_preview_url');
      if (storedUrl) setFileUrl(storedUrl);
    }
  }, []);

  return (
    <div className="w-full h-full flex flex-col bg-canvas overflow-hidden">
      <SplitDashboard initialFileUrl={fileUrl} initialDocId={docId} />
    </div>
  );
};
