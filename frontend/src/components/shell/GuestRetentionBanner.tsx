'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

const DISMISS_KEY = 'docxcheck_guest_bar_dismissed';

export const GuestRetentionBanner: React.FC = () => {
  const { user, workspace } = useWorkspace();
  const isGuest = user ? user.isAnonymous : workspace?.isGuestWorkspace !== false;
  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === '1') {
        setDismissed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  if (!isGuest || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      role="status"
      aria-label="Guest retention notice"
      className="h-9 sm:h-10 bg-[#F4F2EC] border-t border-[#E2DFD6] px-3 sm:px-6 flex items-center justify-between gap-3 text-[11px] text-[#525049] shrink-0 z-10"
    >
      <div className="flex items-center gap-2 min-w-0">
        <ShieldCheck className="w-3.5 h-3.5 text-[#1F6E43] shrink-0" />
        <p className="truncate text-[#57534E]">
          Documents are tenant-isolated and auto-cleaned after 24h for guest sessions
        </p>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss guest retention bar"
          title="Dismiss notice"
          className="p-1 rounded-md text-[#57534E] hover:text-[#141413] hover:bg-[#E6E2D8]/60 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
