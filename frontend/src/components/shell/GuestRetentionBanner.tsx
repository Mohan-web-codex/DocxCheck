'use client';

import React from 'react';
import { ArrowRight, Timer } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

export const GuestRetentionBanner: React.FC = () => {
  const { user, workspace, openUpgradeModal, quotas } = useWorkspace();
  const isGuest = user ? user.isAnonymous : workspace?.isGuestWorkspace !== false;

  if (!isGuest) return null;

  const retentionHours = quotas?.policy?.retentionHours ?? 24;

  return (
    <div className="px-6 pb-6 pt-2 max-w-7xl w-full mx-auto shrink-0">
      <div className="rounded-[20px] bg-[#F6F5F0] border border-[#E6E4DF] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[#ECEAE2] flex items-center justify-center shrink-0">
            <Timer className="w-4 h-4 text-[#C63623]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#1B1B1B] leading-snug">
              Guest workspace activity and temporary artifacts expire after{' '}
              <span className="font-bold text-[#C63623]">{retentionHours} hours</span>.
            </p>
            <p className="text-xs text-[#5C5B56] mt-0.5 leading-relaxed">
              Strict workspace isolation &middot; Private encrypted storage &middot; {retentionHours}-hour automated guest purge.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openUpgradeModal()}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C63623] hover:text-[#FF5A45] transition-colors shrink-0 self-start sm:self-center group"
        >
          <span>Link account to keep persistent history</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </div>
  );
};
