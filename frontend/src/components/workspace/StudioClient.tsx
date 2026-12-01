'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  FileSpreadsheet,
  PenTool,
  RefreshCw,
} from 'lucide-react';
import { OnlineEditorPanel } from '@/components/workspace/OnlineEditorPanel';
import { ConverterClient } from '@/components/workspace/ConverterClient';
import { ExcelClient } from '@/components/workspace/ExcelClient';

type StudioTab = 'editor' | 'converter' | 'excel';

export const StudioClient: React.FC<{ initialTab?: StudioTab }> = ({ initialTab = 'editor' }) => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlTab = searchParams.get('tab') as StudioTab | null;

  const [activeTab, setActiveTab] = useState<StudioTab>(
    urlTab && ['editor', 'converter', 'excel'].includes(urlTab) ? urlTab : initialTab
  );

  useEffect(() => {
    if (urlTab && ['editor', 'converter', 'excel'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const handleSelectTab = (tab: StudioTab) => {
    setActiveTab(tab);
    router.replace(`/workspace/studio?tab=${tab}`, { scroll: false });
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 pb-16">
      {/* Unified Studio Header + Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-black/10">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#1B1B1B] font-display">
            Document Studio
          </h1>
          <p className="text-xs md:text-sm text-[#1B1B1B]/65 mt-0.5">
            Online AI Revision Editor, Deterministic File Converter, and Excel Intelligence in one workspace.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#F0EFEB] border border-black/5 self-start md:self-auto">
          <button
            type="button"
            onClick={() => handleSelectTab('editor')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'editor'
                ? 'bg-[#1B1B1B] text-white shadow-sm'
                : 'text-[#1B1B1B]/70 hover:text-[#1B1B1B]'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Online Editor</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('converter')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'converter'
                ? 'bg-[#1B1B1B] text-white shadow-sm'
                : 'text-[#1B1B1B]/70 hover:text-[#1B1B1B]'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>File Converter</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('excel')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'excel'
                ? 'bg-[#1B1B1B] text-white shadow-sm'
                : 'text-[#1B1B1B]/70 hover:text-[#1B1B1B]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel Intelligence</span>
          </button>
        </div>
      </div>

      {/* Tab Body */}
      {activeTab === 'editor' && <OnlineEditorPanel />}
      {activeTab === 'converter' && <ConverterClient />}
      {activeTab === 'excel' && <ExcelClient />}
    </div>
  );
};
