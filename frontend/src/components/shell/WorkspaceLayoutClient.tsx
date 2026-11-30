'use client';

import React, { useState, useEffect } from 'react';
import { SidebarNav } from '@/components/shell/SidebarNav';
import { TopHeader } from '@/components/shell/TopHeader';
import { ProjectContext } from '@/types/navigation';
import { WorkspaceProvider } from '@/context/WorkspaceContext';

const DEFAULT_WORKSPACE: ProjectContext = {
  id: 'ws_active',
  name: 'Ask Doc Workspace',
  clientOrOrg: 'DocxCheck',
  classification: 'Confidential',
  documentCount: 0,
  lastUpdated: '',
  status: 'active',
};

export const WorkspaceLayoutClient: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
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
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <WorkspaceProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-canvas text-text-main antialiased">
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
              className="flex-1 flex flex-col bg-canvas overflow-y-auto overflow-x-hidden min-w-0 focus:outline-none"
              tabIndex={-1}
              aria-label="Main Work Canvas"
            >
              {children}
            </main>
          </div>
        </div>
      </div>
    </WorkspaceProvider>
  );
};
