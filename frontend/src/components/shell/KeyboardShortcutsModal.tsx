'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Keyboard, X } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

const SHORTCUT_ITEMS = [
  { keys: ['['], desc: 'Toggle left workspace sidebar' },
  { keys: [']'], desc: 'Toggle right contextual inspector (Ask Doc)' },
  { keys: ['Enter'], desc: 'Send Ask Doc prompt / execute custom AI edit' },
  { keys: ['Shift', 'Enter'], desc: 'Insert newline inside prompt composer' },
  { keys: ['Esc'], desc: 'Close modal overlays & inspector popups' },
  { keys: ['?'], desc: 'Open or close Keyboard Shortcuts reference' },
];

export const KeyboardShortcutsModal: React.FC = () => {
  const { isShortcutsModalOpen, setIsShortcutsModalOpen } = useWorkspace();

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isShortcutsModalOpen) {
        setIsShortcutsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isShortcutsModalOpen, setIsShortcutsModalOpen]);

  return (
    <AnimatePresence>
      {isShortcutsModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B1B1B]/35 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard Shortcuts"
          onClick={() => setIsShortcutsModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-[22px] border border-[#E6E4DF] shadow-2xl p-6"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#ECEAE2]">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-[#F0EFEB] text-[#1B1B1B]">
                  <Keyboard className="w-4 h-4 text-[#FF5A45]" />
                </span>
                <div>
                  <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">
                    Keyboard Shortcuts
                  </h3>
                  <p className="text-[11px] text-[#5C5B56]">
                    Power-user navigation across Document Studio &amp; Compare
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsShortcutsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#F0EFEB]"
                aria-label="Close shortcuts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {SHORTCUT_ITEMS.map((item) => (
                <div
                  key={item.desc}
                  className="flex items-center justify-between py-2 px-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2]"
                >
                  <span className="text-xs text-[#1B1B1B] font-medium">{item.desc}</span>
                  <div className="flex items-center gap-1">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-white border border-[#E6E4DF] rounded-md text-[#1B1B1B] shadow-2xs"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
