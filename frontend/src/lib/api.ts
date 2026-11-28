/**
 * DocxCheck - Authoritative API Client (v1)
 * Connects directly to Next.js /api/v1 Route Handlers supporting the
 * Hybrid Guest + Registered Account Architecture.
 */

const API_BASE_URL =
  typeof window !== 'undefined'
    ? '' // In-browser calls target relative Next.js endpoints
    : (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000');

export interface GuestSession {
  token: string;
  guestId: string;
  expiresAt: string;
  isAnonymous: boolean;
  tier: string;
  workspaceId: string;
}

export interface QuotaStatus {
  tier: string;
  isAnonymous: boolean;
  policy: {
    maxUploadsPerDay: number;
    maxBytesPerFile: number;
    maxPagesPerFile: number;
    maxPagesPerDay: number;
    maxConcurrentJobs: number;
    maxChatMessagesPerDay: number;
    maxComparisonsPerDay: number;
    maxDocsPerComparison: number;
    retentionHours: number;
  };
  usage: {
    uploadsToday: number;
    pagesToday: number;
    bytesToday: number;
    chatsToday: number;
    comparisonsToday: number;
    activeJobs: number;
  };
  remaining: {
    uploads: number;
    pages: number;
    chats: number;
    comparisons: number;
  };
  resetsAt: string;
}

export interface UploadSessionResponse {
  uploadSessionId: string;
  uploadUrl: string;
  storagePath: string;
  bucket: string;
  expiresAt: string;
}

export interface DocumentCompleteResponse {
  document: {
    id: string;
    title: string;
    currentVersionId: string;
    status: string;
  };
  job: {
    id: string;
    jobType: string;
    status: string;
    stage: string;
    createdAt: string;
  };
}

export interface ComparisonResponse {
  comparison: {
    id: string;
    workspaceId: string;
    targetDocVersionId: string;
    status: string;
  };
  job: {
    id: string;
    jobType: string;
    status: string;
    createdAt: string;
  };
}

export interface JobStatusResponse {
  id: string;
  jobType: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progressPct?: number;
  stage?: string;
  result?: Record<string, unknown>;
  errorMessage?: string;
  errorCode?: string;
  createdAt: string;
  completedAt?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
  };
}

export class ApiError extends Error {
  statusCode?: number;
  errorCode?: string;
  details?: Record<string, unknown>;

  constructor(message: string, statusCode?: number, errorCode?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
  }
}

/**
 * Storage helpers for authentication token and guest installation ID.
 */
export const getAuthToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('docxcheck_auth_token') || localStorage.getItem('antigravity_jwt_token');
};

export const setAuthToken = (token: string): void => {
  if (typeof window === 'undefined') return;
  localStorage.setItem('docxcheck_auth_token', token);
  // Maintain backward-compatibility key
  localStorage.setItem('antigravity_jwt_token', token);
};

export const clearAuthToken = (): void => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('docxcheck_auth_token');
  localStorage.removeItem('antigravity_jwt_token');
};

export const getInstallationId = (): string => {
  if (typeof window === 'undefined') return 'server_inst_id';
  let instId = localStorage.getItem('docxcheck_installation_id');
  if (!instId) {
    instId = 'inst_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('docxcheck_installation_id', instId);
  }
  return instId;
};

/**
 * Low-level JSON fetch wrapper with authorization headers and error parsing.
 */
async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs: number = 30000
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const token = getAuthToken();
  const instId = getInstallationId();

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-installation-id': instId,
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const url = `${API_BASE_URL}${endpoint}`;
    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const json = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = json?.error?.message || json?.error || `HTTP error ${response.status}`;
      const errorCode = json?.error?.code || 'API_ERROR';
      const details = json?.error?.details || {};
      throw new ApiError(errorMsg, response.status, errorCode, details);
    }

    // Unpack standard envelope if present: { success: true, data: ... }
    if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
      return json.data as T;
    }

    return json as T;
  } catch (error: unknown) {
    clearTimeout(timeoutId);
    if (error instanceof ApiError) throw error;
    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        throw new ApiError('Request timed out after 30 seconds', 408, 'TIMEOUT');
      }
      throw new ApiError(error.message, 0, 'NETWORK_ERROR');
    }
    throw new ApiError('An unknown network error occurred', 0, 'UNKNOWN');
  }
}

/**
 * Calculates SHA-256 hash of a file or ArrayBuffer in the browser.
 */
async function calculateSha256(data: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Primary API Client export for DocxCheck
 */
export const api = {
  /**
   * Hybrid Guest & Account Authentication
   */
  auth: {
    /**
     * Initializes or resumes an anonymous guest session.
     */
    initGuestSession: async (turnstileToken?: string): Promise<GuestSession> => {
      const instId = getInstallationId();
      const res = await request<GuestSession>('/api/v1/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          installationId: instId,
          turnstileToken,
        }),
      });

      if (res?.token) {
        setAuthToken(res.token);
      }
      return res;
    },

    /**
     * Seamlessly upgrades a guest session to a registered account (Magic Link / OAuth).
     */
    linkAccount: async (payload: {
      email?: string;
      code?: string;
      provider?: 'email' | 'google';
      providerToken?: string;
    }): Promise<{ user: { id: string; email: string }; session: { token: string } }> => {
      const res = await request<{ user: { id: string; email: string }; session: { token: string } }>(
        '/api/v1/auth/link',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      if (res?.session?.token) {
        setAuthToken(res.session.token);
      }
      return res;
    },

    // Legacy OTP helpers preserved for backward compatibility
    sendOtp: async (phone: string) => {
      return request<{ message: string }>('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
    },

    verifyOtp: async (phone: string, otp: string) => {
      const res = await request<{ message: string; token: string }>('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp }),
      });
      if (res.token) {
        setAuthToken(res.token);
      }
      return res;
    },
  },

  /**
   * Quota & Anti-Abuse Inspection
   */
  quotas: {
    getQuotas: async (): Promise<QuotaStatus> => {
      return request<QuotaStatus>('/api/v1/quotas', {
        method: 'GET',
      });
    },
  },

  /**
   * Document Ingestion & Storage Pipeline
   */
  documents: {
    /**
     * Step 1: Request pre-signed quarantine upload session
     */
    createUploadSession: async (params: {
      filename: string;
      declaredSizeBytes: number;
      declaredMimeType: string;
      clientSha256: string;
    }): Promise<UploadSessionResponse> => {
      return request<UploadSessionResponse>('/api/v1/documents/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    /**
     * Step 2: Finalize upload, register document version, and trigger extraction
     */
    completeUpload: async (params: {
      uploadSessionId: string;
      storagePath: string;
      filename: string;
      fileSizeBytes: number;
    }): Promise<DocumentCompleteResponse> => {
      return request<DocumentCompleteResponse>('/api/v1/documents/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    /**
     * End-to-end client upload helper:
     * Hashes file, gets quarantine slot, transmits bytes, and triggers worker.
     */
    uploadFile: async (
      file: File,
      onProgress?: (percent: number) => void
    ): Promise<DocumentCompleteResponse> => {
      const arrayBuffer = await file.arrayBuffer();
      const clientSha256 = await calculateSha256(arrayBuffer);

      if (onProgress) onProgress(10);

      // 1. Get signed quarantine upload target
      const session = await api.documents.createUploadSession({
        filename: file.name,
        declaredSizeBytes: file.size,
        declaredMimeType: file.type || 'application/octet-stream',
        clientSha256,
      });

      if (onProgress) onProgress(30);

      // 2. Transmit to upload URL (or mock simulation in local development)
      try {
        if (!session.uploadUrl.includes('.internal')) {
          await fetch(session.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': file.type || 'application/octet-stream' },
            body: file,
          });
        }
      } catch (uploadErr) {
        console.warn('[DocxCheck] Direct quarantine upload skipped in dev environment:', uploadErr);
      }

      if (onProgress) onProgress(80);

      // 3. Finalize and queue background ingest job
      const completeRes = await api.documents.completeUpload({
        uploadSessionId: session.uploadSessionId,
        storagePath: session.storagePath,
        filename: file.name,
        fileSizeBytes: file.size,
      });

      if (onProgress) onProgress(100);

      return completeRes;
    },
  },

  /**
   * Similarity Comparisons
   */
  comparisons: {
    create: async (params: {
      targetDocVersionId: string;
      sourceDocVersionIds: string[];
      comparisonType?: 'exact' | 'semantic' | 'forensic';
    }): Promise<ComparisonResponse> => {
      return request<ComparisonResponse>('/api/v1/comparisons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },
  },

  /**
   * Background Job Tracking
   */
  jobs: {
    get: async (jobId: string): Promise<JobStatusResponse> => {
      return request<JobStatusResponse>(`/api/v1/jobs/${jobId}`, {
        method: 'GET',
      });
    },

    pollUntilComplete: async (
      jobId: string,
      intervalMs: number = 1000,
      maxAttempts: number = 60
    ): Promise<JobStatusResponse> => {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const job = await api.jobs.get(jobId);
        if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
          return job;
        }
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      throw new ApiError(`Job ${jobId} did not complete within timeout`, 408, 'JOB_TIMEOUT');
    },
  },

  /**
   * Legacy Analysis and History APIs (for existing frontend pages)
   */
  analysis: {
    compare: async (params: {
      refFile?: File;
      tgtFile?: File;
      refText?: string;
      tgtText?: string;
    }) => {
      const formData = new FormData();
      if (params.refFile) formData.append('refFile', params.refFile);
      if (params.tgtFile) formData.append('tgtFile', params.tgtFile);
      if (params.refText) formData.append('refText', params.refText);
      if (params.tgtText) formData.append('tgtText', params.tgtText);

      return request<any>('/api/analyze', {
        method: 'POST',
        body: formData,
      });
    },

    webScan: async (document: File) => {
      const formData = new FormData();
      formData.append('document', document);
      return request<any>('/api/webscan', {
        method: 'POST',
        body: formData,
      });
    },

    summarize: async (document: File) => {
      const formData = new FormData();
      formData.append('document', document);
      return request<any>('/api/summarize', {
        method: 'POST',
        body: formData,
      });
    },
  },

  history: {
    getHistory: async () => {
      return request<any[]>('/api/history', {
        method: 'GET',
      });
    },
  },
};
