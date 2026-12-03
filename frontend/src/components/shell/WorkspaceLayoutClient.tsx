'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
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
  const pathname = usePathname();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const { setIsShortcutsModalOpen, slowBootWarning } = useWorkspace();

  // Auto-close mobile drawer on route navigation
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
  }, [setIsShortcutsModalOpen, isMobileSidebarOpen]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#FAF9F5] text-[#1B1B1B] antialiased">
      {/* Desktop Permanent Sidebar */}
      <div className="hidden lg:flex h-full shrink-0">
        <SidebarNav
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
          currentProject={DEFAULT_WORKSPACE}
        />
      </div>

      {/* Mobile & Tablet Slide-Over Drawer */}
      <AnimatePresence>
        {isMobileSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 lg:hidden flex bg-[#1B1B1B]/40 backdrop-blur-xs"
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative h-full flex shadow-2xl"
            >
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
                className="absolute top-3.5 right-3 p-1.5 rounded-lg bg-white/80 text-[#1B1B1B] border border-[#E6E4DF] shadow-2xs"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopHeader
          currentProject={DEFAULT_WORKSPACE}
          isInspectorOpen={isInspectorOpen}
          onToggleInspector={() => setIsInspectorOpen((prev) => !prev)}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
        />

        {slowBootWarning && (
          <div className="bg-[#FFF8E6] border-b border-[#F4A938]/40 px-4 py-2 text-xs text-[#1B1B1B] flex items-center justify-center gap-2 text-center shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#F4A938] animate-pulse shrink-0" />
            <span>Waking up DocxCheck workspace server &mdash; first request may take up to 45 seconds...</span>
          </div>
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <main
            id="main-content"
            className="flex-1 flex flex-col bg-[#FAF9F5] overflow-y-auto overflow-x-hidden min-w-0 min-h-0 focus:outline-none"
            tabIndex={-1}
            aria-label="Main Work Canvas"
          >
            <div className="flex-1 flex flex-col min-w-0 min-h-0">{children}</div>
          </main>
        </div>

        <GuestRetentionBanner />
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
