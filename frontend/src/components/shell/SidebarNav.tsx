'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FileBarChart,
  Files,
  GitCompareArrows,
  Languages,
  LayoutGrid,
  PenTool,
  Settings,
  ShieldCheck,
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
    title: 'WORKSPACE',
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
    title: 'DOCUMENT TOOLS',
    items: [
      {
        id: 'compare',
        href: '/workspace/compare',
        label: 'Compare',
        icon: GitCompareArrows,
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
    title: 'MORE',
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
  const { documents, workspace, user, quotas, openUpgradeModal } = useWorkspace();

  const workspaceTitle = workspace?.name || currentProject.name;
  const isGuest = user ? user.isAnonymous : quotas?.isAnonymous !== false;

  const uploadsUsed = quotas?.usage?.uploadsToday ?? documents.length;
  const uploadsLimit = quotas?.policy?.maxUploadsPerDay ?? 3;
  const uploadPct = uploadsLimit > 0 ? Math.min(100, Math.round((uploadsUsed / uploadsLimit) * 100)) : 0;

  return (
    <aside
      className={`relative flex flex-col bg-[#F6F5F0] border-r border-[#E6E4DF] transition-all duration-200 select-none z-20 shrink-0 ${
        isCollapsed ? 'w-[68px]' : 'w-[240px]'
      }`}
      aria-label="Primary Navigation"
    >
      {/* Brand Header */}
      <div className="flex flex-col border-b border-[#ECEAE2] px-3.5 h-[64px] justify-center">
        {isCollapsed ? (
          <div className="flex items-center justify-center">
            <Link
              href="/"
              className="w-9 h-9 rounded-xl bg-[#1B1B1B] text-white flex items-center justify-center font-heading font-bold text-xs tracking-wider hover:bg-[#FF5A45] transition-colors"
              title="DocxCheck Home"
            >
              DX
            </Link>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
              <div className="w-8 h-8 rounded-xl bg-[#1B1B1B] text-white flex items-center justify-center font-heading font-bold text-xs tracking-wider shrink-0 shadow-xs group-hover:bg-[#FF5A45] transition-colors">
                DX
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-heading font-bold text-[#1B1B1B] leading-tight">
                  DocxCheck
                </div>
                <div className="text-[10px] font-semibold tracking-wider uppercase text-[#5C5B56] truncate">
                  {isGuest ? 'DOC INTELLIGENCE' : workspaceTitle}
                </div>
              </div>
            </Link>

            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1 rounded-lg text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#ECEAE2]/70 transition-colors"
              aria-label="Collapse sidebar"
              title="Collapse sidebar ([)"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 px-2.5 py-3 space-y-4 overflow-y-auto" aria-label="Main Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            {!isCollapsed && (
              <div className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A7870]">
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
                  className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors text-left group ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#ECEAE2]/65'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                  title={isCollapsed ? `${item.label} — ${item.description}` : undefined}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[#1B1B1B] shadow-xs z-0"
                    />
                  )}

                  <Icon
                    className={`relative z-10 w-4 h-4 shrink-0 transition-colors ${
                      isActive ? 'text-white' : 'text-[#5C5B56] group-hover:text-[#1B1B1B]'
                    }`}
                  />

                  {!isCollapsed && (
                    <div className="relative z-10 flex items-center justify-between flex-1 min-w-0">
                      <span className="truncate">{item.label}</span>
                      {liveBadge && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-white text-[#5C5B56] border border-[#E6E4DF]'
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

      {/* Bottom Live Quota & Storage Card matching Figma sidebar footer */}
      {!isCollapsed ? (
        <div className="p-3 mx-2.5 mb-2.5 bg-white border border-[#E6E4DF] rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-[#1B1B1B]">
              {isGuest ? 'Guest Mode' : 'Linked Workspace'}
            </span>
            <span className="font-mono font-semibold text-[#5C5B56] tabular-nums">
              {uploadsUsed}/{uploadsLimit} used
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#ECEAE2] overflow-hidden mb-2">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                uploadPct >= 100 ? 'bg-[#FF5A45]' : 'bg-[#1B1B1B]'
              }`}
              style={{ width: `${uploadPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#5C5B56] truncate flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#1F7A54] shrink-0" />
              <span>{isGuest ? '24h guest limit' : 'Private storage'}</span>
            </span>
            {isGuest && (
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="font-semibold text-[#C63623] hover:text-[#FF5A45] transition-colors shrink-0"
              >
                Upgrade
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="p-2 border-t border-[#ECEAE2] flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-2 text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#ECEAE2]/70 rounded-lg transition-colors"
            aria-label="Expand sidebar"
            title="Expand sidebar ([)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </aside>
  );
};
