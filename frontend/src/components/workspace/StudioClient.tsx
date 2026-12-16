'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeftRight, FileSpreadsheet, PenTool } from 'lucide-react';
import { OnlineEditorPanel } from './OnlineEditorPanel';
import { ConverterClient } from './ConverterClient';
import { ExcelClient } from './ExcelClient';

type StudioTab = 'editor' | 'converter' | 'excel';

export const StudioClient: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab') as StudioTab | null;
  const [activeTab, setActiveTab] = useState<StudioTab>(
    tabParam && ['editor', 'converter', 'excel'].includes(tabParam) ? tabParam : 'editor'
  );

  useEffect(() => {
    if (tabParam && ['editor', 'converter', 'excel'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  const selectTab = (tab: StudioTab) => {
    setActiveTab(tab);
    router.replace(`/workspace/studio?tab=${tab}`, { scroll: false });
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5 pb-12">
      <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[#F3F0E8] border border-[#E6E2D8]">
        {[
          { id: 'editor' as const, label: 'Online Editor', icon: PenTool },
          { id: 'converter' as const, label: 'File Converter', icon: ArrowLeftRight },
          { id: 'excel' as const, label: 'Excel Intelligence', icon: FileSpreadsheet },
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

      {activeTab === 'editor' && <OnlineEditorPanel />}
      {activeTab === 'converter' && <ConverterClient />}
      {activeTab === 'excel' && <ExcelClient />}
    </div>
  );
};
