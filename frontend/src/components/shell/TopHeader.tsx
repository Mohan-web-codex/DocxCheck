'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, ShieldCheck, PanelRight } from 'lucide-react';
import { ProjectContext } from '@/types/navigation';
import { useWorkspace } from '@/context/WorkspaceContext';

interface TopHeaderProps {
  currentProject: ProjectContext;
  isInspectorOpen: boolean;
  onToggleInspector: () => void;
  onSearchClick?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  currentProject,
  isInspectorOpen,
  onToggleInspector,
}) => {
  const pathname = usePathname();
  const { workspace, user, authStatus, documents, workspaceSettings } = useWorkspace();
  const autoOcrEnabled = workspaceSettings?.auto_ocr_enabled ?? true;

  const segments = pathname.split('/').filter(Boolean);
  const activeSubSection =
    segments.length > 1
      ? segments[1].charAt(0).toUpperCase() + segments[1].slice(1)
      : 'Ask Doc';

  const workspaceName = workspace?.name || currentProject.name;

  return (
    <header className="h-[68px] bg-surface border-b border-border-default px-6 flex items-center justify-between shrink-0 z-10">
      {/* Left: Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <nav aria-label="Breadcrumbs" className="flex items-center gap-1.5 text-xs text-text-muted">
          <Link
            href="/"
            className="font-heading font-bold text-text-main flex items-center gap-1.5 hover:text-primary transition-colors"
          >
            <span className="w-2 h-2 rounded-full bg-primary inline-block" />
            <span>DocxCheck</span>
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-border-default shrink-0" />
          <Link
            href="/workspace"
            className="truncate max-w-[180px] font-medium hover:text-text-main transition-colors"
            title={workspaceName}
          >
            {workspaceName}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-border-default shrink-0" />
          <span className="font-semibold text-primary">{activeSubSection}</span>
        </nav>

        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-subtle border border-border-subtle text-[11px] font-medium text-text-muted tabular-nums">
          <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
          <span>{documents.length} {documents.length === 1 ? 'Document' : 'Documents'}</span>
        </div>
      </div>

      {/* Right: Session Status & User Badge */}
      <div className="flex items-center gap-2.5">
        <Link
          href="/workspace/settings"
          title="Configure Default Auto-OCR settings"
          className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
            autoOcrEnabled
              ? 'bg-[#85CDAE]/20 border-[#85CDAE]/50 text-[#1B1B1B]'
              : 'bg-surface-subtle border-border-subtle text-text-muted'
          }`}
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${
              autoOcrEnabled ? 'bg-[#85CDAE]' : 'bg-text-muted/40'
            }`}
          />
          <span>{autoOcrEnabled ? 'Auto-OCR Active' : 'Auto-OCR Off'}</span>
        </Link>

        <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-surface-subtle border border-border-subtle rounded-lg text-xs">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              authStatus === 'ready' ? 'bg-success' : authStatus === 'loading' ? 'bg-warning' : 'bg-danger'
            }`}
          />
          <span className="font-medium text-text-muted text-[11px]">
            {authStatus === 'ready'
              ? user?.isAnonymous
                ? 'Guest Mode (24h)'
                : 'Account Linked'
              : authStatus === 'loading'
              ? 'Initializing...'
              : 'Session Action Needed'}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
            isInspectorOpen
              ? 'bg-primary-soft text-primary border-primary/30'
              : 'bg-surface text-text-muted hover:text-text-main border-border-subtle hover:bg-surface-subtle'
          }`}
          aria-label={isInspectorOpen ? 'Close Inspector aside' : 'Open Inspector aside'}
          aria-expanded={isInspectorOpen}
          title="Toggle Contextual Inspector (Shortcut: ])"
        >
          <PanelRight className="w-4 h-4" />
          <span className="hidden xl:inline">Inspector</span>
        </button>

        <div className="flex items-center gap-2 pl-2 border-l border-border-subtle">
          <div className="w-8 h-8 rounded-full bg-primary-soft text-primary border border-primary/20 flex items-center justify-center font-semibold text-xs shrink-0">
            {user?.email ? user.email.slice(0, 2).toUpperCase() : 'GU'}
          </div>
          <div className="hidden 2xl:flex flex-col text-left">
            <span className="text-xs font-semibold text-text-main leading-tight">
              {user?.email || 'Guest Visitor'}
            </span>
            <span className="text-[10px] text-text-muted leading-tight capitalize">
              {user?.tier?.replace('_', ' ') || 'guest'}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
