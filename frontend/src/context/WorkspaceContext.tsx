'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { MotionConfig } from 'framer-motion';
import { api, ApiError, DocumentRecord, QuotaStatus, WorkspaceSettings, getAuthToken, clearAuthToken } from '@/lib/api';

export type AuthStatus = 'loading' | 'ready' | 'unauthorized' | 'expired' | 'error';
export type InterfaceDensity = 'comfortable' | 'compact';

export interface WorkspaceUser {
  id: string;
  isAnonymous: boolean;
  tier: string;
  email?: string;
}

export interface WorkspaceInfo {
  id: string;
  name: string;
  isGuestWorkspace?: boolean;
  expiresAt?: string | null;
}

export interface UpgradeReason {
  code?: string;
  message?: string;
  resource?: string;
  limit?: number;
  used?: number;
}

interface WorkspaceContextType {
  // Auth & Tenant Context
  authStatus: AuthStatus;
  authError: string | null;
  user: WorkspaceUser | null;
  workspace: WorkspaceInfo | null;
  quotas: QuotaStatus | null;
  workspaceSettings: WorkspaceSettings | null;
  documents: DocumentRecord[];
  documentsLoading: boolean;
  initOrRefreshSession: (forceNewGuest?: boolean) => Promise<void>;
  refreshQuotas: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshDocuments: () => Promise<DocumentRecord[]>;
  linkAccount: (email: string) => Promise<boolean>;
  // Shared Conversion, Upgrade Modal & Display State
  slowBootWarning: boolean;
  isUpgradeModalOpen: boolean;
  upgradeReason: UpgradeReason | null;
  openUpgradeModal: (reason?: UpgradeReason) => void;
  closeUpgradeModal: () => void;
  density: InterfaceDensity;
  setDensity: (density: InterfaceDensity) => void;
  isShortcutsModalOpen: boolean;
  setIsShortcutsModalOpen: (open: boolean) => void;
  // Backward-compatible compare state
  sourceFiles: File[];
  targetFiles: File[];
  setSourceFiles: (files: File[]) => void;
  setTargetFiles: (files: File[]) => void;
  isReady: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [quotas, setQuotas] = useState<QuotaStatus | null>(null);
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceSettings | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState<boolean>(false);

  const [slowBootWarning, setSlowBootWarning] = useState<boolean>(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);
  const [upgradeReason, setUpgradeReason] = useState<UpgradeReason | null>(null);
  const [density, setDensityState] = useState<InterfaceDensity>('comfortable');
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState<boolean>(false);

  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [targetFiles, setTargetFiles] = useState<File[]>([]);

  const isReady = sourceFiles.length > 0 && targetFiles.length > 0;

  const openUpgradeModal = useCallback((reason?: UpgradeReason) => {
    setUpgradeReason(reason || null);
    setIsUpgradeModalOpen(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setIsUpgradeModalOpen(false);
    setUpgradeReason(null);
  }, []);

  const setDensity = useCallback((next: InterfaceDensity) => {
    setDensityState(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('docxcheck_density', next);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedDensity = localStorage.getItem('docxcheck_density');
      if (savedDensity === 'compact' || savedDensity === 'comfortable') {
        setDensityState(savedDensity);
      }
    }
  }, []);

  // Sync reduced_motion & density attributes on <html>
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = workspaceSettings?.reduced_motion ? 'true' : 'false';
      document.documentElement.dataset.density = density;
    }
  }, [workspaceSettings?.reduced_motion, density]);

  // Listen globally for 429 QUOTA_EXCEEDED / 403 TIER_LIMIT_EXCEEDED + slow cold-start signals
  useEffect(() => {
    const onQuotaEvent = (e: Event) => {
      const custom = e as CustomEvent<{ code?: string; message?: string; quotaInfo?: UpgradeReason }>;
      openUpgradeModal({
        code: custom.detail?.code,
        message: custom.detail?.message,
        resource: custom.detail?.quotaInfo?.resource,
        limit: custom.detail?.quotaInfo?.limit,
        used: custom.detail?.quotaInfo?.used,
      });
    };
    const onSlowWake = (e: Event) => {
      const custom = e as CustomEvent<{ active?: boolean }>;
      setSlowBootWarning(Boolean(custom.detail?.active));
    };
    const onSessionRefreshed = (e: Event) => {
      const custom = e as CustomEvent<{ user?: WorkspaceUser; workspace?: WorkspaceInfo }>;
      if (custom.detail?.user) {
        setUser({
          id: custom.detail.user.id,
          isAnonymous: custom.detail.user.isAnonymous,
          tier: custom.detail.user.tier,
          email: custom.detail.user.email,
        });
      }
      if (custom.detail?.workspace) {
        setWorkspace(custom.detail.workspace);
      }
      setAuthStatus('ready');
      setAuthError(null);
      setSlowBootWarning(false);
    };
    window.addEventListener('docxcheck:quota-limit', onQuotaEvent);
    window.addEventListener('docxcheck:slow-wake', onSlowWake);
    window.addEventListener('docxcheck:session-refreshed', onSessionRefreshed);
    return () => {
      window.removeEventListener('docxcheck:quota-limit', onQuotaEvent);
      window.removeEventListener('docxcheck:slow-wake', onSlowWake);
      window.removeEventListener('docxcheck:session-refreshed', onSessionRefreshed);
    };
  }, [openUpgradeModal]);

  useEffect(() => {
    if (authStatus !== 'loading') {
      setSlowBootWarning(false);
      return;
    }
    const timer = setTimeout(() => setSlowBootWarning(true), 3500);
    return () => clearTimeout(timer);
  }, [authStatus]);

  const refreshQuotas = useCallback(async () => {
    try {
      const q = await api.quotas.getQuotas();
      setQuotas(q);
      setUser((prev) =>
        prev ? { ...prev, tier: q.tier, isAnonymous: q.isAnonymous } : prev
      );
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 401) {
        setAuthStatus(err.errorCode === 'TOKEN_EXPIRED' ? 'expired' : 'unauthorized');
      }
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await api.settings.get();
      if (res?.settings) {
        setWorkspaceSettings(res.settings);
      }
    } catch {
      // Non-fatal during bootstrap
    }
  }, []);

  const refreshDocuments = useCallback(async (): Promise<DocumentRecord[]> => {
    setDocumentsLoading(true);
    try {
      const docs = await api.documents.list();
      setDocuments(docs);
      return docs;
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 401) {
        setAuthStatus(err.errorCode === 'TOKEN_EXPIRED' ? 'expired' : 'unauthorized');
      }
      return [];
    } finally {
      setDocumentsLoading(false);
    }
  }, []);

  const initOrRefreshSession = useCallback(async (forceNewGuest: boolean = false) => {
    setAuthStatus('loading');
    setAuthError(null);

    try {
      if (forceNewGuest) {
        clearAuthToken();
      }

      const existingToken = !forceNewGuest ? getAuthToken() : null;
      const decoded = existingToken ? decodeJwtPayload(existingToken) : null;
      const isTokenValid =
        Boolean(decoded?.sub) &&
        (!decoded?.exp || decoded.exp * 1000 > Date.now() + 30000);

      if (existingToken && isTokenValid && decoded) {
        setUser({
          id: decoded.sub,
          isAnonymous: Boolean(decoded.is_anonymous),
          tier: decoded.is_anonymous ? 'guest' : (decoded.tier || 'registered_free'),
          email: decoded.email,
        });
        setWorkspace({
          id: decoded.workspace_id || `ws_${decoded.sub}`,
          name: decoded.is_anonymous ? 'Guest Workspace' : 'My Workspace',
          isGuestWorkspace: Boolean(decoded.is_anonymous),
        });

        try {
          const q = await api.quotas.getQuotas();
          setQuotas(q);
          setUser((prev) => (prev ? { ...prev, tier: q.tier, isAnonymous: q.isAnonymous } : prev));
          setAuthStatus('ready');
          await Promise.all([refreshDocuments(), refreshSettings()]);
          return;
        } catch (err) {
          if (!(err instanceof ApiError) || err.statusCode !== 401) {
            throw err;
          }
          clearAuthToken();
        }
      }

      // Auto-initialize transparent anonymous guest session
      const session = await api.auth.initGuestSession();
      setUser({
        id: session.user.id,
        isAnonymous: session.user.isAnonymous,
        tier: session.user.tier,
        email: session.user.email,
      });
      setWorkspace(session.workspace);
      setAuthStatus('ready');

      await Promise.all([refreshQuotas(), refreshDocuments(), refreshSettings()]);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 401) {
          setAuthStatus(err.errorCode === 'TOKEN_EXPIRED' ? 'expired' : 'unauthorized');
        } else {
          setAuthStatus('error');
        }
        setAuthError(err.message);
      } else {
        setAuthStatus('error');
        setAuthError(err instanceof Error ? err.message : 'Unable to connect to workspace service.');
      }
    }
  }, [refreshDocuments, refreshQuotas, refreshSettings]);

  const linkAccount = useCallback(async (email: string): Promise<boolean> => {
    const res = await api.auth.linkAccount({ email, provider: 'email_magic_link' });
    if (res?.user) {
      setUser({
        id: res.user.id,
        isAnonymous: res.user.isAnonymous,
        tier: res.user.tier,
        email: res.user.email,
      });
      setWorkspace((prev) =>
        prev ? { ...prev, isGuestWorkspace: false, name: `${email.split('@')[0]}'s Workspace`, expiresAt: null } : prev
      );
      await refreshQuotas();
      return true;
    }
    return false;
  }, [refreshQuotas]);

  useEffect(() => {
    initOrRefreshSession(false);
  }, [initOrRefreshSession]);

  return (
    <WorkspaceContext.Provider
      value={{
        authStatus,
        authError,
        user,
        workspace,
        quotas,
        workspaceSettings,
        documents,
        documentsLoading,
        initOrRefreshSession,
        refreshQuotas,
        refreshSettings,
        refreshDocuments,
        linkAccount,
        slowBootWarning,
        isUpgradeModalOpen,
        upgradeReason,
        openUpgradeModal,
        closeUpgradeModal,
        density,
        setDensity,
        isShortcutsModalOpen,
        setIsShortcutsModalOpen,
        sourceFiles,
        targetFiles,
        setSourceFiles,
        setTargetFiles,
        isReady,
      }}
    >
      <MotionConfig reducedMotion={workspaceSettings?.reduced_motion ? 'always' : 'user'}>
        {children}
      </MotionConfig>
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (context === undefined) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
}
