'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, X } from 'lucide-react';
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
      // ignore
    }
  };

  return (
    <div
      role="status"
      aria-label="Guest retention notice"
      className="h-[38px] bg-[#F3F0E8] border-t border-[#E6E2D8] px-3 sm:px-6 flex items-center justify-between gap-3 text-[11px] text-[#57534E] shrink-0 z-10"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Clock className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
        <p className="truncate">
          Guest workspace activity and cached vector artifacts expire after <span className="font-semibold text-[#D9381E]">24 hours</span>.
        </p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <Link href="/workspace/settings" className="hidden sm:inline font-semibold text-[#D9381E] hover:underline">
          Workspace privacy &rarr;
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss guest retention bar"
          className="p-1 rounded-md text-[#57534E] hover:text-[#141413] hover:bg-[#E6E2D8]/60 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
