'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { SidebarNav } from '@/components/shell/SidebarNav';
import { TopHeader } from '@/components/shell/TopHeader';
import { GuestRetentionBanner } from '@/components/shell/GuestRetentionBanner';
import { KeyboardShortcutsModal } from '@/components/shell/KeyboardShortcutsModal';
import { ProjectContext } from '@/types/navigation';
import { WorkspaceProvider, useWorkspace } from '@/context/WorkspaceContext';

const DEFAULT_WORKSPACE: ProjectContext = {
  id: 'ws_active',
  name: 'Ask Doc Workspace',
  clientOrOrg: 'DocxCheck',
  classification: 'Confidential',
  documentCount: 0,
  lastUpdated: '',
  status: 'active',
};

const WorkspaceInnerLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const { setIsShortcutsModalOpen, slowBootWarning } = useWorkspace();

  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileSidebarOpen) {
        setIsMobileSidebarOpen(false);
        return;
      }
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        return;
      }
      if (e.key === '[') {
        e.preventDefault();
        setIsSidebarCollapsed((p) => !p);
      } else if (e.key === ']') {
        e.preventDefault();
        setIsInspectorOpen((p) => !p);
      } else if (e.key === '?') {
        e.preventDefault();
        setIsShortcutsModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setIsShortcutsModalOpen, isMobileSidebarOpen]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#FBF9F5] text-[#141413] antialiased">
      <div className="hidden lg:flex h-full shrink-0">
        <SidebarNav
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((p) => !p)}
          currentProject={DEFAULT_WORKSPACE}
        />
      </div>

      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-[#141413]/40"
          onClick={() => setIsMobileSidebarOpen(false)}
        >
          <div className="relative h-full flex" onClick={(e) => e.stopPropagation()}>
            <SidebarNav
              isCollapsed={false}
              onToggleCollapse={() => setIsMobileSidebarOpen(false)}
              onNavigateMobile={() => setIsMobileSidebarOpen(false)}
              currentProject={DEFAULT_WORKSPACE}
            />
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 p-1.5 rounded-lg bg-white text-[#141413] border border-[#E6E2D8]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopHeader
          currentProject={DEFAULT_WORKSPACE}
          isInspectorOpen={isInspectorOpen}
          onToggleInspector={() => setIsInspectorOpen((p) => !p)}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
        />

        {slowBootWarning && (
          <div className="bg-[#FEF6EE] border-b border-[#F5D5B8] px-4 py-2 text-xs text-[#141413] flex items-center justify-center gap-2 shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#B45309] animate-pulse shrink-0" />
            <span>Waking up DocxCheck workspace server &mdash; first request may take a moment...</span>
          </div>
        )}

        <main
          id="main-content"
          className="flex-1 flex flex-col bg-[#FBF9F5] overflow-y-auto overflow-x-hidden min-w-0 min-h-0 focus:outline-none"
          tabIndex={-1}
        >
          <div className="flex-1 flex flex-col min-w-0 min-h-0">{children}</div>
        </main>

        <GuestRetentionBanner />
      </div>

      <KeyboardShortcutsModal />
    </div>
  );
};

export const WorkspaceLayoutClient: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <WorkspaceProvider>
    <WorkspaceInnerLayout>{children}</WorkspaceInnerLayout>
  </WorkspaceProvider>
);
