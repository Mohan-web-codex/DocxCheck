'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Menu, PanelRight, ShieldCheck } from 'lucide-react';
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
  const { workspace, user, authStatus, quotas, workspaceSettings } = useWorkspace();
  const autoOcrEnabled = workspaceSettings?.auto_ocr_enabled ?? true;
  const isGuest = user ? user.isAnonymous : quotas?.isAnonymous !== false;

  const segments = pathname.split('/').filter(Boolean);
  const lastSeg = segments[segments.length - 1] || 'workspace';
  const activeSubSection = ROUTE_LABELS[lastSeg] || lastSeg;
  const isAskDocRoute = pathname === '/workspace';

  const activeJobs = quotas?.usage?.activeJobs ?? 0;
  const workspaceName = workspace?.name || currentProject.name;

  return (
    <header className="h-[64px] bg-[#FAF9F5] border-b border-[#E2DFD6] px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0 z-10">
      {/* Left: Mobile Drawer Trigger & Archival Breadcrumb */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open workspace navigation"
            className="lg:hidden p-2 rounded-xl text-[#171614] bg-white border border-[#E2DFD6] hover:bg-[#EFECE4] transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <nav aria-label="Breadcrumbs" className="flex items-center gap-1.5 text-xs text-[#525049] min-w-0">
          <Link
            href="/"
            className="hidden sm:inline font-medium text-[#525049] hover:text-[#171614] transition-colors shrink-0"
          >
            Workspace
          </Link>
          <span className="hidden sm:inline text-[#C8C3B6] shrink-0">/</span>
          <span className="font-display font-semibold text-base text-[#171614] truncate max-w-[165px] sm:max-w-none" title={workspaceName}>
            {activeSubSection}
          </span>
        </nav>
      </div>

      {/* Right: Auto-OCR Pill, Live Guest Quota Pill, Activity Bell, Inspector & Profile */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <Link
          href="/workspace/settings"
          title="Configure Language & Backend Auto-OCR pipeline"
          className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors ${autoOcrEnabled
            ? 'bg-[#EEF7F2] border-[#B8DFCA] text-[#1A6B4A] hover:bg-[#E1F1E8]'
            : 'bg-[#EFECE4] border-[#E2DFD6] text-[#525049]'
            }`}
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${autoOcrEnabled ? 'bg-[#1A6B4A]' : 'bg-[#8E8B82]'
              }`}
          />
          <span>{autoOcrEnabled ? 'Auto-OCR Active' : 'Auto-OCR Off'}</span>
        </Link>

        {isGuest ? (
          <Link
            href="/workspace/settings"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-[#F3F0E8] hover:bg-[#EAE6DC] border border-[#E6E2D8] rounded-full text-[11px] font-medium text-[#141413] transition-colors"
            title="Documents are tenant-isolated and auto-cleaned after 24h for guest sessions"
          >
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full ${authStatus === 'ready' ? 'bg-[#1F6E43]' : authStatus === 'loading' ? 'bg-[#B45309]' : 'bg-[#D9381E]'
                }`}
            />
            <span>Open Access</span>
          </Link>
        ) : (
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-[#EEF7F2] border border-[#B8DFCA] rounded-full text-[11px] font-semibold text-[#1F6E43]">
            <ShieldCheck className="w-3 h-3 text-[#1F6E43]" />
            <span className="truncate max-w-[160px]">{user?.email || 'Linked Account'}</span>
          </div>
        )}

        <Link
          href="/workspace/activity"
          aria-label="Recent Activity & Queue"
          title="Recent Activity & Live Job Queue"
          className="relative p-2 rounded-xl text-[#525049] hover:text-[#171614] hover:bg-[#EFECE4] transition-colors"
        >
          <Bell className="w-4 h-4" />
          {activeJobs > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C93B26] ring-2 ring-[#FAF9F5]" />
          )}
        </Link>

        {isAskDocRoute && (
          <button
            type="button"
            onClick={onToggleInspector}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors ${isInspectorOpen
              ? 'bg-[#171614] text-white border-[#171614]'
              : 'bg-white text-[#525049] hover:text-[#171614] border-[#E2DFD6] hover:bg-[#EFECE4]'
              }`}
            aria-label={isInspectorOpen ? 'Close Inspector aside' : 'Open Inspector aside'}
            aria-expanded={isInspectorOpen}
            title="Toggle Contextual Inspector (])"
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Inspector</span>
          </button>
        )}

        <Link
          href="/workspace/settings"
          title={isGuest ? 'Workspace Settings' : 'Workspace Account'}
          className="w-8 h-8 rounded-full bg-[#141413] text-white flex items-center justify-center font-heading font-bold text-xs shrink-0 hover:bg-[#D9381E] transition-colors"
        >
          {user?.email ? user.email.slice(0, 2).toUpperCase() : 'G'}
        </Link>
      </div>
    </header>
  );
};
