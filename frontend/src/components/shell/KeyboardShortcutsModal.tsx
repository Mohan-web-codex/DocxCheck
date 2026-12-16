'use client';

import React from 'react';
import { Keyboard, X } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

const SHORTCUTS = [
  { keys: '[', desc: 'Toggle sidebar navigation' },
  { keys: ']', desc: 'Toggle inspector panel' },
  { keys: '?', desc: 'Open keyboard shortcuts' },
  { keys: 'Esc', desc: 'Close active drawer or dialog' },
];

export const KeyboardShortcutsModal: React.FC = () => {
  const { isShortcutsModalOpen, setIsShortcutsModalOpen } = useWorkspace();
  if (!isShortcutsModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/40 p-4"
      onClick={() => setIsShortcutsModalOpen(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-[#E6E2D8] p-5 space-y-4 shadow-editorial"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-heading font-bold text-[#141413]">
            <Keyboard className="w-4 h-4 text-[#D9381E]" />
            <span>Keyboard Shortcuts</span>
          </div>
          <button
            type="button"
            onClick={() => setIsShortcutsModalOpen(false)}
            className="p-1 rounded-lg text-[#57534E] hover:text-[#141413] hover:bg-[#F3F0E8]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="divide-y divide-[#ECE9E0]">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="py-2.5 flex items-center justify-between text-xs">
              <span className="text-[#57534E]">{s.desc}</span>
              <kbd className="px-2 py-0.5 rounded bg-[#F3F0E8] border border-[#E6E2D8] font-mono font-semibold text-[#141413]">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
