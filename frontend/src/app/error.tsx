'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#1B1B1B] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-[26px] border border-[#E6E4DF] shadow-editorial p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#C63623]">
            Workspace Interrupt
          </span>
          <h1 className="text-2xl font-heading font-bold text-[#1B1B1B]">
            Something interrupted this view.
          </h1>
          <p className="text-xs text-[#5C5B56] leading-relaxed">
            {error?.message || 'An unexpected rendering issue occurred. Your workspace documents remain safely stored.'}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry View</span>
          </button>
          <Link
            href="/workspace"
            className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#F6F5F0] hover:bg-[#ECEAE2] text-[#1B1B1B] text-xs font-semibold border border-[#E6E4DF] transition-colors"
          >
            Return to Ask Doc
          </Link>
        </div>
      </div>
    </div>
  );
}
