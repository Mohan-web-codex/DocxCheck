'use client';

import React, { useEffect, useState } from 'react';
import { ArrowRight, Timer, X } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

const DISMISS_KEY = 'docxcheck_guest_bar_dismissed';

export const GuestRetentionBanner: React.FC = () => {
  const { user, workspace, openUpgradeModal, quotas } = useWorkspace();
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

  const retentionHours = quotas?.policy?.retentionHours ?? 24;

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
        <Timer className="w-3.5 h-3.5 text-[#C93B26] shrink-0" />
        <p className="truncate">
          <span className="font-semibold text-[#171614]">Guest workspace:</span>{' '}
          temporary files &amp; runs purge after{' '}
          <span className="font-mono font-semibold text-[#C93B26] tabular-nums">{retentionHours}h</span>
          <span className="hidden md:inline"> &middot; Tenant-isolated private storage</span>
        </p>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => openUpgradeModal()}
          className="inline-flex items-center gap-1 font-semibold text-[#C93B26] hover:text-[#A92E1C] transition-colors whitespace-nowrap group"
        >
          <span className="hidden sm:inline">Link email to keep history</span>
          <span className="sm:hidden">Save workspace</span>
          <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss guest retention bar"
          title="Dismiss notice"
          className="p-1 rounded-md text-[#525049] hover:text-[#171614] hover:bg-[#E2DFD6]/60 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
