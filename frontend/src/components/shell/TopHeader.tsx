'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Menu, PanelRight, Sparkles } from 'lucide-react';
import { ProjectContext } from '@/types/navigation';
import { useWorkspace } from '@/context/WorkspaceContext';

interface TopHeaderProps {
  currentProject: ProjectContext;
  isInspectorOpen: boolean;
  onToggleInspector: () => void;
  onOpenMobileMenu?: () => void;
  onSearchClick?: () => void;
}

const ROUTE_LABELS: Record<string, string> = {
  workspace: 'Ask Doc',
  library: 'My Documents',
  activity: 'Recent Activity',
  compare: 'Compare Documents',
  'summarize-translate': 'Summarize & Translate',
  summarize: 'Summarize & Translate',
  translate: 'Summarize & Translate',
  studio: 'Document Studio',
  converter: 'Document Studio',
  excel: 'Document Studio',
  tools: 'Document Studio',
  reports: 'Reports & Insights',
  settings: 'Settings',
};

export const TopHeader: React.FC<TopHeaderProps> = ({
  currentProject,
  isInspectorOpen,
  onToggleInspector,
  onOpenMobileMenu,
}) => {
  const pathname = usePathname();
  const { workspace, user, authStatus, quotas, workspaceSettings, openUpgradeModal } = useWorkspace();
  const autoOcrEnabled = workspaceSettings?.auto_ocr_enabled ?? true;
  const isGuest = user ? user.isAnonymous : quotas?.isAnonymous !== false;

  const segments = pathname.split('/').filter(Boolean);
  const lastSeg = segments[segments.length - 1] || 'workspace';
  const activeSubSection = ROUTE_LABELS[lastSeg] || lastSeg;
  const isAskDocRoute = pathname === '/workspace';

  const chatsUsed = quotas?.usage?.chatsToday ?? 0;
  const chatsLimit = quotas?.policy?.maxChatMessagesPerDay ?? 5;
  const activeJobs = quotas?.usage?.activeJobs ?? 0;
  const workspaceName = workspace?.name || currentProject.name;

  return (
    <header className="h-[64px] bg-[#FAF9F5]/95 backdrop-blur-sm border-b border-[#E6E4DF] px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0 z-10">
      {/* Left: Mobile Drawer Trigger & Clean Figma Breadcrumb */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open workspace navigation"
            className="lg:hidden p-2 rounded-xl text-[#1B1B1B] bg-white border border-[#E6E4DF] hover:bg-[#F0EFEB] transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <nav aria-label="Breadcrumbs" className="flex items-center gap-1.5 text-xs text-[#5C5B56] min-w-0">
          <Link
            href="/"
            className="hidden sm:inline font-heading font-medium text-[#7A7870] hover:text-[#1B1B1B] transition-colors shrink-0"
          >
            Workspace
          </Link>
          <span className="hidden sm:inline text-[#C8C5BC] shrink-0">/</span>
          <span className="font-semibold text-[#1B1B1B] truncate max-w-[160px] sm:max-w-none" title={workspaceName}>
            {activeSubSection}
          </span>
        </nav>
      </div>

      {/* Right: Mint Auto-OCR pill, Live Guest Quota pill, Activity Bell, Inspector & Profile */}
      <div className="flex items-center gap-2.5">
        <Link
          href="/workspace/settings"
          title="Configure Language & Backend Auto-OCR pipeline"
          className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors ${autoOcrEnabled
            ? 'bg-[#85CDAE]/25 border-[#85CDAE]/60 text-[#1B1B1B] hover:bg-[#85CDAE]/35'
            : 'bg-[#F0EFEB] border-[#E6E4DF] text-[#5C5B56]'
            }`}
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${autoOcrEnabled ? 'bg-[#1F7A54]' : 'bg-[#8E8C84]'
              }`}
          />
          <span>{autoOcrEnabled ? 'Auto-OCR Active' : 'Auto-OCR Off'}</span>
        </Link>

        {isGuest ? (
          <button
            type="button"
            onClick={() => openUpgradeModal()}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-[#F0EFEB] hover:bg-[#ECEAE2] border border-[#E6E4DF] rounded-full text-[11px] font-semibold text-[#1B1B1B] transition-colors tabular-nums"
            title="Guest quotas reset daily · Click to link email"
          >
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full ${authStatus === 'ready' ? 'bg-[#1F7A54]' : authStatus === 'loading' ? 'bg-[#F4A938]' : 'bg-[#DC2626]'
                }`}
            />
            <span>
              Guest Mode ({chatsUsed}/{chatsLimit})
            </span>
          </button>
        ) : (
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-[#85CDAE]/20 border border-[#85CDAE]/50 rounded-full text-[11px] font-semibold text-[#1B1B1B]">
            <Sparkles className="w-3 h-3 text-[#1F7A54]" />
            <span>{user?.email || 'Linked Account'}</span>
          </div>
        )}

        <Link
          href="/workspace/activity"
          aria-label="Recent Activity & Queue"
          title="Recent Activity & Live Job Queue"
          className="relative p-2 rounded-xl text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#F0EFEB] transition-colors"
        >
          <Bell className="w-4 h-4" />
          {activeJobs > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF5A45] ring-2 ring-[#FAF9F5]" />
          )}
        </Link>

        {isAskDocRoute && (
          <button
            type="button"
            onClick={onToggleInspector}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors ${isInspectorOpen
              ? 'bg-[#1B1B1B] text-white border-[#1B1B1B]'
              : 'bg-white text-[#5C5B56] hover:text-[#1B1B1B] border-[#E6E4DF] hover:bg-[#F0EFEB]'
              }`}
            aria-label={isInspectorOpen ? 'Close Inspector aside' : 'Open Inspector aside'}
            aria-expanded={isInspectorOpen}
            title="Toggle Contextual Inspector (])"
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Inspector</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => openUpgradeModal()}
          title={isGuest ? 'Upgrade & Save Workspace' : 'Workspace Account'}
          className="w-8 h-8 rounded-full bg-[#1B1B1B] text-white flex items-center justify-center font-heading font-bold text-xs shrink-0 hover:bg-[#FF5A45] transition-colors"
        >
          {user?.email ? user.email.slice(0, 2).toUpperCase() : 'G'}
        </button>
      </div>
    </header>
  );
};
