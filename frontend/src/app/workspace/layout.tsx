import React from 'react';
import { WorkspaceLayoutClient } from '@/components/shell/WorkspaceLayoutClient';

export const dynamic = 'force-dynamic';

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceLayoutClient>{children}</WorkspaceLayoutClient>;
}
