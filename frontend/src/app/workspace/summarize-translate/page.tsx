import React, { Suspense } from 'react';
import { SummarizeTranslateClient } from '@/components/workspace/SummarizeTranslateClient';

export const dynamic = 'force-dynamic';

function SummarizeTranslateSkeleton() {
  return (
    <div className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto bg-[#FBF9F5]">
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start">
        <div className="rounded-[16px] bg-white border border-[#E6E2D8] p-5 space-y-4">
          <div className="h-5 w-32 rounded bg-[#F3F0E8] animate-pulse" />
          <div className="h-24 rounded-xl bg-[#F3F0E8] animate-pulse" />
          <div className="h-32 rounded-xl bg-[#F3F0E8] animate-pulse" />
        </div>
        <div className="rounded-[16px] bg-white border border-[#E6E2D8] p-6 space-y-4 min-h-[420px]">
          <div className="h-6 w-56 rounded bg-[#F3F0E8] animate-pulse" />
          <div className="h-48 rounded-xl bg-[#F3F0E8]/70 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export default function SummarizeTranslatePage() {
  return (
    <Suspense fallback={<SummarizeTranslateSkeleton />}>
      <SummarizeTranslateClient />
    </Suspense>
  );
}
