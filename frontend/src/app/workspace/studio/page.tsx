import React, { Suspense } from 'react';
import { StudioClient } from '@/components/workspace/StudioClient';

export const dynamic = 'force-dynamic';

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-text-muted">Loading Document Studio...</div>}>
      <StudioClient />
    </Suspense>
  );
}
