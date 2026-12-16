'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ChevronRight,
  ChevronsLeft,
  FileBarChart,
  Files,
  GitCompareArrows,
  HardDrive,
  Languages,
  LayoutGrid,
  PenTool,
  Settings,
} from 'lucide-react';
import { NavSection, ProjectContext } from '@/types/navigation';
import { useWorkspace } from '@/context/WorkspaceContext';

interface SidebarNavProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onNavigateMobile?: () => void;
  currentProject: ProjectContext;
}

interface NavItemConfig {
  id: NavSection;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefixes?: string[];
}

const NAV_GROUPS: Array<{ title: string; items: NavItemConfig[] }> = [
  {
    title: 'WORKSPACE',
    items: [
      { id: 'workspace', href: '/workspace', label: 'Ask Doc', icon: LayoutGrid },
      { id: 'library', href: '/workspace/library', label: 'My Documents', icon: Files },
      { id: 'activity', href: '/workspace/activity', label: 'Recent Activity', icon: Activity },
    ],
  },
  {
    title: 'DOCUMENT TOOLS',
    items: [
      { id: 'compare', href: '/workspace/compare', label: 'Compare', icon: GitCompareArrows },
      {
        id: 'summarize-translate',
        href: '/workspace/summarize-translate',
        label: 'Summarize & Translate',
        icon: Languages,
        matchPrefixes: ['/workspace/summarize-translate', '/workspace/summarize', '/workspace/translate'],
      },
      {
        id: 'studio',
        href: '/workspace/studio',
        label: 'Document Studio',
        icon: PenTool,
        matchPrefixes: ['/workspace/studio', '/workspace/converter', '/workspace/excel', '/workspace/tools'],
      },
      { id: 'reports', href: '/workspace/reports', label: 'Reports', icon: FileBarChart },
    ],
  },
  {
    title: 'MORE',
    items: [{ id: 'settings', href: '/workspace/settings', label: 'Settings', icon: Settings }],
  },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  isCollapsed,
  onToggleCollapse,
  onNavigateMobile,
  currentProject,
}) => {
  const pathname = usePathname();
  const { documents, workspace, user, quotas } = useWorkspace();
  const isGuest = user ? user.isAnonymous : quotas?.isAnonymous !== false;
  const workspaceTitle = workspace?.name || currentProject.name;

  return (
    <aside
      className={`relative flex flex-col bg-[#F3F0E8] border-r border-[#E6E2D8] transition-all duration-200 select-none z-20 shrink-0 ${
        isCollapsed ? 'w-[68px]' : 'w-[232px]'
      }`}
      aria-label="Primary Navigation"
    >
      <div className="flex flex-col border-b border-[#E6E2D8] px-3.5 h-[56px] justify-center">
        {isCollapsed ? (
          <div className="flex items-center justify-center">
            <Link
              href="/"
              className="w-9 h-9 rounded-xl overflow-hidden border border-[#E6E2D8] bg-[#141413] flex items-center justify-center hover:border-[#D9381E] transition-colors"
              title="DocxCheck Home"
            >
              <img src="/logo.jpg" alt="DocxCheck" className="w-full h-full object-cover" />
            </Link>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
              <div className="w-8 h-8 rounded-xl overflow-hidden bg-[#141413] border border-[#E6E2D8] flex items-center justify-center shrink-0 group-hover:border-[#D9381E] transition-colors">
                <img src="/logo.jpg" alt="DocxCheck" className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-heading font-bold text-[#141413] leading-tight">DocxCheck</div>
                <div className="text-[10px] font-semibold tracking-wider uppercase text-[#57534E] truncate">
                  {isGuest ? 'DOC INTELLIGENCE' : workspaceTitle}
                </div>
              </div>
            </Link>
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1 rounded-lg text-[#57534E] hover:text-[#141413] hover:bg-[#E6E2D8]/60 transition-colors shrink-0"
              aria-label="Collapse sidebar"
              title="Collapse sidebar ([)"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <nav className="flex-1 px-2.5 py-3 space-y-4 overflow-y-auto overflow-x-hidden" aria-label="Main Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            {!isCollapsed && (
              <div className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#57534E]">
                {group.title}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/workspace'
                  ? pathname === '/workspace'
                  : item.matchPrefixes
                    ? item.matchPrefixes.some((p) => pathname.startsWith(p))
                    : pathname.startsWith(item.href);
              const badge = item.id === 'library' && documents.length > 0 ? String(documents.length) : undefined;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={onNavigateMobile}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#141413] text-white font-semibold'
                      : 'text-[#57534E] hover:text-[#141413] hover:bg-[#E6E2D8]/55'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#57534E]'}`} />
                  {!isCollapsed && (
                    <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
                      <span className="truncate">{item.label}</span>
                      {badge && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums shrink-0 ${
                            isActive ? 'bg-white/20 text-white' : 'bg-white text-[#57534E] border border-[#E6E2D8]'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {isCollapsed ? (
        <div className="p-2 border-t border-[#E6E2D8] flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-2 text-[#57534E] hover:text-[#141413] hover:bg-[#E6E2D8]/60 rounded-lg transition-colors"
            aria-label="Expand sidebar"
            title="Expand sidebar ([)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="p-3 border-t border-[#E6E2D8]">
          <Link
            href="/workspace/library"
            className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white border border-[#E6E2D8] hover:border-[#D6D0C2] transition-colors"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#141413] leading-tight">Workspace Storage</div>
              <div className="text-[10px] font-mono text-[#57534E] tabular-nums mt-0.5">
                {documents.length} {documents.length === 1 ? 'file' : 'files'} indexed
              </div>
            </div>
            <HardDrive className="w-3.5 h-3.5 text-[#57534E] shrink-0" />
          </Link>
        </div>
      )}
    </aside>
  );
};
