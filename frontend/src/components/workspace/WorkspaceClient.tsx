'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { SplitDashboard } from './SplitDashboard';

const WorkspaceInner: React.FC = () => {
  const searchParams = useSearchParams();
  const docId = searchParams.get('doc') || searchParams.get('docId');
  return <SplitDashboard initialDocId={docId} />;
};

export const WorkspaceClient: React.FC = () => (
  <Suspense
    fallback={
      <div className="flex-1 p-6 max-w-4xl w-full mx-auto space-y-4">
        <div className="h-10 w-72 mx-auto rounded-xl bg-[#F3F0E8] animate-pulse" />
        <div className="h-44 rounded-2xl bg-white border border-[#E6E2D8] animate-pulse" />
      </div>
    }
  >
    <WorkspaceInner />
  </Suspense>
);
