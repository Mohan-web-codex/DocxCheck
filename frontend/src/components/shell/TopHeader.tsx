'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Home, Menu } from 'lucide-react';
import { ProjectContext } from '@/types/navigation';
import { useWorkspace } from '@/context/WorkspaceContext';

interface TopHeaderProps {
  currentProject: ProjectContext;
  isInspectorOpen?: boolean;
  onToggleInspector?: () => void;
  onOpenMobileMenu?: () => void;
}

const ROUTE_LABELS: Record<string, string> = {
  workspace: 'Ask Doc',
  library: 'My Documents',
  activity: 'Recent Activity',
  compare: 'Compare',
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

export const TopHeader: React.FC<TopHeaderProps> = ({ currentProject, onOpenMobileMenu }) => {
  const pathname = usePathname();
  const { workspace, user, quotas } = useWorkspace();
  const segments = pathname.split('/').filter(Boolean);
  const lastSeg = segments[segments.length - 1] || 'workspace';
  const activeSubSection = ROUTE_LABELS[lastSeg] || lastSeg;
  const activeJobs = quotas?.usage?.activeJobs ?? 0;

  return (
    <header className="h-[56px] bg-[#FBF9F5] border-b border-[#E6E2D8] px-4 sm:px-6 flex items-center justify-between gap-2 shrink-0 z-10">
      <div className="flex items-center gap-2.5 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open workspace navigation"
            className="lg:hidden p-2 rounded-xl text-[#141413] bg-white border border-[#E6E2D8] hover:bg-[#F3F0E8] transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <nav aria-label="Breadcrumbs" className="flex items-center gap-1.5 text-xs text-[#57534E] min-w-0">
          <Link
            href="/"
            className="hidden sm:inline-flex items-center gap-1 font-medium text-[#57534E] hover:text-[#141413] transition-colors shrink-0"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Home</span>
          </Link>
          <span className="hidden sm:inline text-[#D6D0C2] shrink-0">/</span>
          <span className="font-semibold text-[13px] text-[#141413] truncate" title={workspace?.name || currentProject.name}>
            {activeSubSection}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <Link
          href="/workspace/activity"
          aria-label="Recent Activity"
          className="relative p-2 rounded-xl text-[#57534E] hover:text-[#141413] hover:bg-[#F3F0E8] transition-colors"
        >
          <Bell className="w-4 h-4" />
          {activeJobs > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D9381E] ring-2 ring-[#FBF9F5]" />
          )}
        </Link>
        <Link
          href="/workspace/settings"
          title="Workspace Settings"
          className="w-8 h-8 rounded-full bg-[#141413] text-white flex items-center justify-center font-heading font-bold text-xs shrink-0 hover:bg-[#D9381E] transition-colors"
        >
          {user?.email ? user.email.slice(0, 2).toUpperCase() : 'G'}
        </Link>
      </div>
    </header>
  );
};
