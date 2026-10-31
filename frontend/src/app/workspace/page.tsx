'use client';

import React, { useEffect, useState } from 'react';
import { SplitDashboard } from '../../components/workspace/SplitDashboard';

export default function WorkspacePage() {
  const [fileUrl, setFileUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('Sample Document');
  const [pageCount, setPageCount] = useState<number>(3);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedUrl = sessionStorage.getItem('doc_preview_url');
      const storedName = sessionStorage.getItem('doc_file_name');
      const storedPages = sessionStorage.getItem('doc_page_count');

      if (storedUrl) setFileUrl(storedUrl);
      if (storedName) setFileName(storedName);
      if (storedPages) setPageCount(parseInt(storedPages, 10) || 3);
    }
  }, []);

  return (
    <div className="w-full h-full flex flex-col bg-canvas overflow-hidden">
      <SplitDashboard
        initialFileUrl={fileUrl}
        initialFileName={fileName}
        initialPageCount={pageCount}
      />
    </div>
  );
}
