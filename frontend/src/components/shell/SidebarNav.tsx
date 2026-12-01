'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutGrid,
  Files,
  GitCompareArrows,
  Languages,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Settings,
  Activity,
  FileBarChart,
  PenTool,
} from 'lucide-react';
import { NavSection, ProjectContext } from '@/types/navigation';
import { useWorkspace } from '@/context/WorkspaceContext';

interface SidebarNavProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  currentProject: ProjectContext;
}

interface NavItemConfig {
  id: NavSection;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  description: string;
  matchPrefixes?: string[];
}

interface NavGroupConfig {
  title: string;
  items: NavItemConfig[];
}

const NAV_GROUPS: NavGroupConfig[] = [
  {
    title: 'Workspace',
    items: [
      {
        id: 'workspace',
        href: '/workspace',
        label: 'Ask Doc',
        icon: LayoutGrid,
        description: 'Grounded Q&A, AI signals, and source trace',
      },
      {
        id: 'library',
        href: '/workspace/library',
        label: 'My Documents',
        icon: Files,
        description: 'Workspace document library & quarantine',
      },
      {
        id: 'activity',
        href: '/workspace/activity',
        label: 'Recent Activity',
        icon: Activity,
        description: 'Live job execution & history',
      },
    ],
  },
  {
    title: 'Document Tools',
    items: [
      {
        id: 'compare',
        href: '/workspace/compare',
        label: 'Compare',
        icon: GitCompareArrows,
        badge: 'M:N',
        description: 'Multi-document forensic alignment & web origin search',
      },
      {
        id: 'summarize-translate',
        href: '/workspace/summarize-translate',
        label: 'Summarize & Translate',
        icon: Languages,
        description: 'Cited synthesis, translation & one-click handoff',
        matchPrefixes: ['/workspace/summarize-translate', '/workspace/summarize', '/workspace/translate'],
      },
      {
        id: 'studio',
        href: '/workspace/studio',
        label: 'Document Studio',
        icon: PenTool,
        badge: '3-in-1',
        description: 'Online Editor, File Converter & Excel Intelligence',
        matchPrefixes: ['/workspace/studio', '/workspace/converter', '/workspace/excel', '/workspace/tools'],
      },
      {
        id: 'reports',
        href: '/workspace/reports',
        label: 'Reports',
        icon: FileBarChart,
        description: 'Forensic evidence dossiers & 7-format exports',
      },
    ],
  },
  {
    title: 'More',
    items: [
      {
        id: 'settings',
        href: '/workspace/settings',
        label: 'Settings',
        icon: Settings,
        description: 'Language, Auto-OCR, privacy & account upgrade',
      },
    ],
  },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  isCollapsed,
  onToggleCollapse,
  currentProject,
}) => {
  const pathname = usePathname();
  const { documents, workspace, user } = useWorkspace();

  const workspaceTitle = workspace?.name || currentProject.name;
  const workspaceScopeId = workspace?.id ? workspace.id.slice(0, 12) : 'initializing...';

  return (
    <aside
      className={`relative flex flex-col bg-surface border-r border-border-default transition-all duration-200 select-none z-20 ${
        isCollapsed ? 'w-[68px]' : 'w-[248px]'
      }`}
      aria-label="Primary Navigation"
    >
      {/* Brand & Workspace Selector */}
      <div className="flex flex-col border-b border-border-subtle p-3 h-[68px] justify-center">
        {isCollapsed ? (
          <div className="flex items-center justify-center">
            <Link
              href="/"
              className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center font-heading font-bold text-sm tracking-wider hover:bg-primary hover:text-white transition-colors"
              title="DocxCheck Home"
            >
              DX
            </Link>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
              <div className="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center font-heading font-bold text-sm tracking-wider shrink-0 shadow-xs group-hover:bg-primary-hover transition-colors">
                DX
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-heading font-bold tracking-wider uppercase text-primary flex items-center gap-1">
                  <span>DocxCheck</span>
                  <span className="text-[10px] px-1.5 py-0.2 bg-surface-subtle text-text-main rounded font-mono font-medium">
                    {user?.isAnonymous ? 'Guest' : 'Pro'}
                  </span>
                </div>
                <div className="text-xs font-medium text-text-muted truncate mt-0.5" title={workspaceTitle}>
                  {workspaceTitle}
                </div>
              </div>
            </Link>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-2 space-y-3 overflow-y-auto" aria-label="Main Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            {!isCollapsed && (
              <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-text-muted/80">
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

              const liveBadge = item.id === 'library' ? String(documents.length) : item.badge;

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors text-left relative group ${
                    isActive
                      ? 'bg-[#1B1B1B] text-white font-semibold shadow-xs'
                      : 'text-text-muted hover:text-text-main hover:bg-surface-subtle'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                  title={isCollapsed ? `${item.label} — ${item.description}` : undefined}
                >
                  {isActive && (
                    <div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-coral rounded-r" />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive ? 'text-white' : 'text-text-muted group-hover:text-text-main'
                    }`}
                  />

                  {!isCollapsed && (
                    <div className="flex items-center justify-between flex-1 min-w-0">
                      <span className="truncate">{item.label}</span>
                      {liveBadge && (
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded font-mono font-semibold tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-surface-subtle text-text-muted border border-border-subtle'
                          }`}
                        >
                          {liveBadge}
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

      {/* Isolated Tenancy Notice */}
      {!isCollapsed && (
        <div className="p-3 mx-2 mb-2 bg-surface-subtle border border-border-subtle rounded-xl text-[11px] text-text-muted">
          <div className="flex items-center gap-1.5 font-semibold text-text-main text-[11px] mb-1">
            <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
            <span>RLS Isolated Workspace</span>
          </div>
          <p className="line-clamp-2 leading-relaxed">
            {user?.isAnonymous ? '24h ephemeral sandbox. Link an email anytime to save your work.' : 'Persistent workspace with tenant-scoped storage.'}
          </p>
          <div className="mt-1.5 flex items-center gap-1 font-mono text-[10px] text-primary">
            <span>Scope:</span>
            <span className="font-semibold truncate">{workspaceScopeId}</span>
          </div>
        </div>
      )}

      {/* Collapse Toggle */}
      <div className="p-2 border-t border-border-subtle flex items-center justify-between">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-full flex items-center justify-center gap-2 px-2.5 py-2 text-xs font-medium text-text-muted hover:text-text-main hover:bg-surface-subtle rounded-lg transition-colors"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isCollapsed ? 'Expand sidebar ([)' : 'Collapse sidebar ([)'}
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4" />
              <span className="flex-1 text-left">Collapse Panel</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-surface border border-border-subtle rounded text-text-muted">
                [
              </kbd>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
