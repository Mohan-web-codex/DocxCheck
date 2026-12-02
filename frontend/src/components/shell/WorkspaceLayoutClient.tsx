'use client';

import React, { useState, useEffect } from 'react';
import { SidebarNav } from '@/components/shell/SidebarNav';
import { TopHeader } from '@/components/shell/TopHeader';
import { GuestRetentionBanner } from '@/components/shell/GuestRetentionBanner';
import { GuestUpgradeModal } from '@/components/shell/GuestUpgradeModal';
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
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const { setIsShortcutsModalOpen } = useWorkspace();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
        setIsSidebarCollapsed((prev) => !prev);
      } else if (e.key === ']') {
        e.preventDefault();
        setIsInspectorOpen((prev) => !prev);
      } else if (e.key === '?') {
        e.preventDefault();
        setIsShortcutsModalOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setIsShortcutsModalOpen]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#FAF9F5] text-[#1B1B1B] antialiased">
      <SidebarNav
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        currentProject={DEFAULT_WORKSPACE}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopHeader
          currentProject={DEFAULT_WORKSPACE}
          isInspectorOpen={isInspectorOpen}
          onToggleInspector={() => setIsInspectorOpen((prev) => !prev)}
        />

        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <main
            id="main-content"
            className="flex-1 flex flex-col bg-[#FAF9F5] overflow-y-auto overflow-x-hidden min-w-0 focus:outline-none"
            tabIndex={-1}
            aria-label="Main Work Canvas"
          >
            <div className="flex-1 flex flex-col min-h-0">{children}</div>
            <GuestRetentionBanner />
          </main>
        </div>
      </div>

      <GuestUpgradeModal />
      <KeyboardShortcutsModal />
    </div>
  );
};

export const WorkspaceLayoutClient: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <WorkspaceProvider>
      <WorkspaceInnerLayout>{children}</WorkspaceInnerLayout>
    </WorkspaceProvider>
  );
};
