import React, { Suspense } from 'react';
import { SummarizeTranslateClient } from '@/components/workspace/SummarizeTranslateClient';

export const dynamic = 'force-dynamic';

export default function SummarizeTranslatePage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-text-muted">Loading Summarize &amp; Translate...</div>}>
      <SummarizeTranslateClient />
    </Suspense>
  );
}
