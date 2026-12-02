'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileSpreadsheet,
  PenTool,
  RefreshCw,
} from 'lucide-react';
import { OnlineEditorPanel } from '@/components/workspace/OnlineEditorPanel';
import { ConverterClient } from '@/components/workspace/ConverterClient';
import { ExcelClient } from '@/components/workspace/ExcelClient';

type StudioTab = 'editor' | 'converter' | 'excel';

const STUDIO_TABS: Array<{
  id: StudioTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'editor', label: 'Online Editor', icon: PenTool },
  { id: 'converter', label: 'File Converter', icon: RefreshCw },
  { id: 'excel', label: 'Excel Intelligence', icon: FileSpreadsheet },
];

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
    <div className="p-6 max-w-7xl w-full mx-auto space-y-6 pb-12">
      {/* Unified Studio Header + Animated Pill Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-[#E6E4DF]">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#1B1B1B] font-heading">
            Document Studio
          </h1>
          <p className="text-xs md:text-sm text-[#5C5B56] mt-0.5">
            Online AI Revision Editor, Deterministic File Converter, and Excel Intelligence in one workspace.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1.5 rounded-full bg-[#F0EFEB] border border-[#E6E4DF] self-start md:self-auto">
          {STUDIO_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectTab(t.id)}
                className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
                  active ? 'text-white' : 'text-[#5C5B56] hover:text-[#1B1B1B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="studio-active-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#1B1B1B] shadow-sm z-0"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Smooth Animated Tab Switch */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
        >
          {activeTab === 'editor' && <OnlineEditorPanel />}
          {activeTab === 'converter' && <ConverterClient />}
          {activeTab === 'excel' && <ExcelClient />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
