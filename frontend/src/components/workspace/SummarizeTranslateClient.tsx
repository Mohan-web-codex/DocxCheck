'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Languages, Sparkles } from 'lucide-react';
import { SummarizeClient } from './SummarizeClient';
import { TranslateClient } from './TranslateClient';

type UnifiedMode = 'summarize' | 'translate' | 'summarize_and_translate';

export const SummarizeTranslateClient: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get('mode') as UnifiedMode | null;
  const [activeTab, setActiveTab] = useState<UnifiedMode>(
    modeParam && ['summarize', 'translate', 'summarize_and_translate'].includes(modeParam) ? modeParam : 'summarize'
  );

  useEffect(() => {
    if (modeParam && ['summarize', 'translate', 'summarize_and_translate'].includes(modeParam)) {
      setActiveTab(modeParam);
    }
  }, [modeParam]);

  const selectTab = (mode: UnifiedMode) => {
    setActiveTab(mode);
    router.replace(`/workspace/summarize-translate?mode=${mode}`, { scroll: false });
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5 pb-12">
      <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[#F3F0E8] border border-[#E6E2D8]">
        {[
          { id: 'summarize' as const, label: 'Summarize', icon: Sparkles },
          { id: 'translate' as const, label: 'Translate Directly', icon: Languages },
          { id: 'summarize_and_translate' as const, label: 'Summarize & Translate', icon: Sparkles },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                active ? 'bg-[#141413] text-white' : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'translate' ? <TranslateClient /> : <SummarizeClient />}
    </div>
  );
};
