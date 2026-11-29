'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Server,
  Database,
  Activity,
  ShieldCheck,
  UploadCloud,
  FileText,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Download,
  Trash2,
  Clock,
  Terminal,
  KeyRound,
  ExternalLink,
} from 'lucide-react';

interface ApiLogEntry {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  requestId: string;
  response: unknown;
}

interface SystemHealth {
  api: { status: string; environment: string; uptimeSeconds: number; nodeVersion: string };
  database: { mongodb: string; postgresql: string };
  storage: { provider: string; activeObjects: number; buckets: string[] };
  worker: { status: string; queuedJobsCount: number; activeLeasedJobsCount: number };
}

interface QuotaData {
  tier: string;
  isAnonymous: boolean;
  policy: {
    maxUploadsPerDay: number;
    maxBytesPerFile: number;
    maxPagesPerDoc: number;
    maxPagesPerDay: number;
    maxConcurrentJobs: number;
    retentionHours: number;
  };
  usage: {
    uploadsToday: number;
    pagesToday: number;
    chatsToday: number;
    comparisonsToday: number;
  };
  remaining: {
    uploads: number;
    pages: number;
    chats: number;
    comparisons: number;
  };
  resetsAt: string;
}

interface ExtractedDoc {
  id: string;
  title: string;
  fileType: string;
  status: string;
  currentVersion?: {
    id: string;
    versionNumber: number;
    sha256: string;
    fileSizeBytes: number;
    pageCount: number;
    status: string;
    fullText: string;
    extractedPages: Array<{ pageNumber: number; rawText: string; charCount: number }>;
  };
}

interface JobState {
  id: string;
  jobType: string;
  status: string;
  stage: string;
  attemptCount: number;
  maxAttempts: number;
  result?: Record<string, unknown>;
  errorMessage?: string;
  createdAt: string;
}

export default function BackendLabClient() {
  const [token, setToken] = useState<string | null>(null);
  const [guestUser, setGuestUser] = useState<Record<string, unknown> | null>(null);
  const [guestWorkspace, setGuestWorkspace] = useState<Record<string, unknown> | null>(null);

  // Panel A: System Health
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  // Panel B: Quotas
  const [quotas, setQuotas] = useState<QuotaData | null>(null);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  // Panel C: Upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadResult, setUploadResult] = useState<{ documentId: string; jobId: string } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Panel D: Document Extraction
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [extractedDoc, setExtractedDoc] = useState<ExtractedDoc | null>(null);
  const [extractLoading, setExtractLoading] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [deleteStatus, setDeleteStatus] = useState<string | null>(null);

  // Panel E: Job Monitoring
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobState, setJobState] = useState<JobState | null>(null);
  const [isJobPolling, setIsJobPolling] = useState(false);

  // Panel F: API Response Inspector
  const [apiLogs, setApiLogs] = useState<ApiLogEntry[]>([]);

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Core Request Helper with Instrumentation for Panel F
  const executeApi = useCallback(
    async (
      url: string,
      options: RequestInit = {}
    ): Promise<{ ok: boolean; status: number; data: unknown; requestId: string }> => {
      const startTime = performance.now();
      const requestId = `req_lab_${Math.random().toString(36).substring(2, 9)}`;

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Request-Id': requestId,
        ...(options.headers as Record<string, string>),
      };

      if (token && !headers['Authorization']) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      try {
        const res = await fetch(url, {
          ...options,
          headers,
        });

        const durationMs = Math.round(performance.now() - startTime);
        const json = await res.json().catch(() => ({ raw: 'Non-JSON response' }));

        const entry: ApiLogEntry = {
          id: requestId,
          timestamp: new Date().toLocaleTimeString(),
          method: options.method || 'GET',
          url,
          status: res.status,
          durationMs,
          requestId: res.headers.get('x-request-id') || requestId,
          response: json,
        };

        setApiLogs((prev) => [entry, ...prev.slice(0, 19)]); // keep last 20

        return {
          ok: res.ok,
          status: res.status,
          data: json,
          requestId: entry.requestId,
        };
      } catch (err: unknown) {
        const durationMs = Math.round(performance.now() - startTime);
        const msg = err instanceof Error ? err.message : 'Network error';

        const entry: ApiLogEntry = {
          id: requestId,
          timestamp: new Date().toLocaleTimeString(),
          method: options.method || 'GET',
          url,
          status: 0,
          durationMs,
          requestId,
          response: { error: msg },
        };

        setApiLogs((prev) => [entry, ...prev.slice(0, 19)]);
        return { ok: false, status: 0, data: { error: msg }, requestId };
      }
    },
    [token]
  );

  // Fetch System Health (Panel A)
  const fetchHealth = useCallback(async () => {
    setHealthLoading(true);
    const res = await executeApi('/api/v1/dev/system-health');
    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      setHealth((res.data as { data: SystemHealth }).data);
    }
    setHealthLoading(false);
  }, [executeApi]);

  // Fetch Quotas (Panel B)
  const fetchQuotas = useCallback(async () => {
    if (!token) return;
    const res = await executeApi('/api/v1/quotas');
    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      setQuotas((res.data as { data: QuotaData }).data);
    }
  }, [executeApi, token]);

  // Init Guest Session (Panel B)
  const handleInitGuest = async () => {
    const res = await executeApi('/api/v1/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ installationId: 'dev_lab_inst_' + Date.now() }),
    });

    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      const d = (res.data as { data: { token: string; user: Record<string, unknown>; workspace: Record<string, unknown> } }).data;
      setToken(d.token);
      setGuestUser(d.user);
      setGuestWorkspace(d.workspace);
    }
  };

  // Link Account (Panel B)
  const handleLinkAccount = async () => {
    if (!linkEmail || !token) return;
    setLinkMessage(null);
    const res = await executeApi('/api/v1/auth/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: linkEmail, provider: 'email_magic_link' }),
    });

    if (res.ok) {
      setLinkMessage('Account upgraded successfully. All documents preserved.');
      fetchQuotas();
    } else {
      setLinkMessage('Linking failed. Check API inspector for error details.');
    }
  };

  // Upload Direct (Panel C)
  const handleUpload = async () => {
    if (!selectedFile || !token) return;
    setIsUploading(true);
    setUploadProgress(20);
    setUploadError(null);
    setUploadResult(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    setUploadProgress(50);
    const res = await executeApi('/api/v1/documents/upload-direct', {
      method: 'POST',
      body: formData,
    });

    setUploadProgress(100);
    setIsUploading(false);

    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      const payload = (res.data as { data: { document: { id: string }; job: { id: string } } }).data;
      setUploadResult({
        documentId: payload.document.id,
        jobId: payload.job.id,
      });
      setActiveDocId(payload.document.id);
      setActiveJobId(payload.job.id);
      fetchQuotas();
      // Development lab auto-trigger to process real extraction immediately
      await executeApi('/api/v1/dev/trigger-worker', { method: 'POST' });
    } else {
      const err = res.data && typeof res.data === 'object' && 'error' in res.data ? (res.data as { error: { message: string } }).error.message : 'Upload failed';
      setUploadError(err);
    }
  };

  // Fetch Extracted Document (Panel D)
  const fetchDocument = useCallback(async () => {
    if (!activeDocId || !token) return;
    setExtractLoading(true);
    const res = await executeApi(`/api/v1/documents/${activeDocId}`);
    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      setExtractedDoc((res.data as { data: { document: ExtractedDoc } }).data.document);
    }
    setExtractLoading(false);
  }, [activeDocId, executeApi, token]);

  // Download Document (Panel D)
  const handleDownload = async () => {
    if (!activeDocId || !token) return;
    const res = await executeApi(`/api/v1/documents/${activeDocId}/download`);
    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      const payload = (res.data as { data: { downloadUrl: string } }).data;
      setDownloadUrl(payload.downloadUrl);
    }
  };

  // Delete Document (Panel D)
  const handleDelete = async () => {
    if (!activeDocId || !token) return;
    const res = await executeApi(`/api/v1/documents/${activeDocId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setDeleteStatus('Document and derived pages deleted successfully.');
      setExtractedDoc(null);
      fetchQuotas();
    }
  };

  // Poll Job (Panel E)
  const pollJob = useCallback(async () => {
    if (!activeJobId || !token) return;
    const res = await executeApi(`/api/v1/jobs/${activeJobId}`);
    if (res.ok && res.data && typeof res.data === 'object' && 'data' in res.data) {
      const job = (res.data as { data: { job: JobState } }).data.job;
      setJobState(job);
      if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') {
        setIsJobPolling(false);
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        if (job.status === 'succeeded' && activeDocId) {
          fetchDocument();
        }
      }
    }
  }, [activeDocId, activeJobId, executeApi, fetchDocument, token]);

  // Initial Health check
  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  // Refresh quotas when token established
  useEffect(() => {
    if (token) {
      fetchQuotas();
    }
  }, [token, fetchQuotas]);

  // Job Polling Loop
  useEffect(() => {
    if (activeJobId && token) {
      setIsJobPolling(true);
      pollJob();
      pollIntervalRef.current = setInterval(pollJob, 1000);
    }
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [activeJobId, token, pollJob]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8 font-sans">
      <header className="max-w-7xl mx-auto mb-8 border-b border-slate-800 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-xs font-mono font-semibold bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded">
              INTERNAL LAB ONLY
            </span>
            <span className="text-xs text-slate-500 font-mono">/__dev/backend-lab</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white mt-1">
            DocxCheck Backend Engineering Console
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Phase 0 &amp; Phase 1 Vertical Slice Verification Harness (Server-Enforced Development Environment).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchHealth}
            disabled={healthLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 rounded border border-slate-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            Refresh Health
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ============================================================== */}
        {/* PANEL A: System Health                                         */}
        {/* ============================================================== */}
        <section className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              Panel A: System Health
            </h2>
            <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Live
            </span>
          </div>

          {health ? (
            <div className="space-y-3 text-xs">
              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-blue-400" /> API Server
                </span>
                <span className="font-mono text-emerald-400 font-semibold uppercase">{health.api.status} (Up {health.api.uptimeSeconds}s)</span>
              </div>

              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-indigo-400" /> PostgreSQL 16
                </span>
                <span className="font-mono text-indigo-300">{health.database.postgresql}</span>
              </div>

              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-amber-400" /> Legacy MongoDB
                </span>
                <span className="font-mono text-amber-300">{health.database.mongodb}</span>
              </div>

              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-400" /> Private Quarantine
                </span>
                <span className="font-mono text-purple-300">{health.storage.activeObjects} stored objects</span>
              </div>

              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-teal-400" /> Queue Daemon
                </span>
                <span className="font-mono text-teal-300">{health.worker.queuedJobsCount} queued / {health.worker.activeLeasedJobsCount} leased</span>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500">Checking system diagnostics...</div>
          )}
        </section>

        {/* ============================================================== */}
        {/* PANEL B: Guest Session & Quotas                                */}
        {/* ============================================================== */}
        <section className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400" />
              Panel B: Guest Session &amp; Quotas
            </h2>
            <button
              onClick={handleInitGuest}
              className="text-[11px] px-2 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 rounded transition font-medium"
            >
              {token ? 'Regenerate Session' : 'Create Anonymous Session'}
            </button>
          </div>

          {token && guestUser ? (
            <div className="space-y-3 text-xs">
              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">User ID:</span>
                  <span className="text-slate-200 truncate max-w-[180px]">{String(guestUser.id || '')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status:</span>
                  <span className="text-amber-400 font-semibold">{guestUser.isAnonymous ? 'Anonymous Guest' : 'Registered Account'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Workspace:</span>
                  <span className="text-slate-200 truncate max-w-[180px]">{String(guestWorkspace?.id || '')}</span>
                </div>
              </div>

              {quotas && (
                <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">Daily Quotas (Enforced Server-Side)</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="bg-slate-900 p-1.5 rounded">
                      <div className="text-slate-500">Uploads</div>
                      <div className="text-emerald-400 font-bold">{quotas.usage.uploadsToday} / {quotas.policy.maxUploadsPerDay}</div>
                    </div>
                    <div className="bg-slate-900 p-1.5 rounded">
                      <div className="text-slate-500">Max File Size</div>
                      <div className="text-blue-400 font-bold">{Math.round(quotas.policy.maxBytesPerFile / (1024 * 1024))} MB</div>
                    </div>
                    <div className="bg-slate-900 p-1.5 rounded">
                      <div className="text-slate-500">Daily Pages</div>
                      <div className="text-purple-400 font-bold">{quotas.usage.pagesToday} / {quotas.policy.maxPagesPerDay}</div>
                    </div>
                    <div className="bg-slate-900 p-1.5 rounded">
                      <div className="text-slate-500">Retention</div>
                      <div className="text-amber-400 font-bold">{quotas.policy.retentionHours}h Ephemeral</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Lossless Upgrade Test Form */}
              <div className="pt-2 border-t border-slate-800/80">
                <span className="text-[11px] font-medium text-slate-400 block mb-1.5">
                  Test Lossless Account Upgrade
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="email"
                    value={linkEmail}
                    onChange={(e) => setLinkEmail(e.target.value)}
                    placeholder="researcher@university.edu"
                    className="flex-1 bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={handleLinkAccount}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-xs rounded text-slate-200 border border-slate-700"
                  >
                    Link
                  </button>
                </div>
                {linkMessage && <p className="text-[10px] text-emerald-400 mt-1">{linkMessage}</p>}
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500">
              Click &quot;Create Anonymous Session&quot; to test guest access.
            </div>
          )}
        </section>

        {/* ============================================================== */}
        {/* PANEL C: Document Upload & Quarantine                          */}
        {/* ============================================================== */}
        <section className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <UploadCloud className="w-4 h-4 text-blue-400" />
              Panel C: Document Upload
            </h2>
            <span className="text-[11px] font-mono text-slate-400">PDF / DOCX / TXT</span>
          </div>

          <div className="space-y-3 text-xs flex-1 flex flex-col justify-between">
            <div>
              <div className="border border-dashed border-slate-700 hover:border-slate-500 rounded p-4 text-center cursor-pointer bg-slate-950/40">
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setSelectedFile(e.target.files[0]);
                      setUploadResult(null);
                      setUploadError(null);
                    }
                  }}
                  className="block w-full text-xs text-slate-400 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-slate-200 hover:file:bg-slate-700 cursor-pointer"
                />
              </div>

              {selectedFile && (
                <div className="mt-2.5 p-2 bg-slate-950/80 rounded border border-slate-800 text-[11px] font-mono space-y-0.5">
                  <div className="text-slate-300 font-semibold truncate">{selectedFile.name}</div>
                  <div className="text-slate-500">Size: {(selectedFile.size / 1024).toFixed(1)} KB</div>
                </div>
              )}

              {isUploading && (
                <div className="mt-3 space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Uploading &amp; Quarantining...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-500 h-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="mt-2.5 p-2 bg-red-950/40 border border-red-800/60 rounded text-[11px] text-red-300 flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadResult && (
                <div className="mt-2.5 p-2 bg-emerald-950/40 border border-emerald-800/60 rounded text-[11px] text-emerald-300 font-mono space-y-1">
                  <div className="flex items-center gap-1 font-semibold text-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Quarantined &amp; Enqueued
                  </div>
                  <div>Doc ID: {uploadResult.documentId.slice(0, 16)}...</div>
                  <div>Job ID: {uploadResult.jobId.slice(0, 16)}...</div>
                </div>
              )}
            </div>

            <button
              onClick={handleUpload}
              disabled={!selectedFile || !token || isUploading}
              className="w-full mt-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-xs rounded transition flex items-center justify-center gap-1.5"
            >
              {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
              Upload to Private Quarantine
            </button>
          </div>
        </section>

        {/* ============================================================== */}
        {/* PANEL E: Asynchronous Job Monitoring                           */}
        {/* ============================================================== */}
        <section className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-400" />
              Panel E: Job Monitoring
            </h2>
            {isJobPolling && (
              <span className="text-[10px] text-purple-400 flex items-center gap-1 font-mono">
                <Loader2 className="w-3 h-3 animate-spin" /> Polling
              </span>
            )}
          </div>

          {jobState ? (
            <div className="space-y-2.5 text-xs font-mono">
              <div className="p-2.5 bg-slate-950/60 rounded border border-slate-800 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Job ID:</span>
                  <span className="text-slate-300 truncate max-w-[170px]">{jobState.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Type:</span>
                  <span className="text-slate-200">{jobState.jobType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status:</span>
                  <span
                    className={`font-semibold uppercase ${
                      jobState.status === 'succeeded'
                        ? 'text-emerald-400'
                        : jobState.status === 'failed'
                        ? 'text-red-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {jobState.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Stage:</span>
                  <span className="text-blue-400">{jobState.stage}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Attempt:</span>
                  <span className="text-slate-300">{jobState.attemptCount} / {jobState.maxAttempts}</span>
                </div>
              </div>

              {jobState.result && Object.keys(jobState.result).length > 0 && (
                <div className="p-2 bg-slate-950/80 rounded border border-slate-800 text-[11px]">
                  <div className="text-slate-400 font-semibold mb-1">Result Metadata:</div>
                  <pre className="text-[10px] text-emerald-300 overflow-x-auto">
                    {JSON.stringify(jobState.result, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500">
              No active job. Upload a document to observe async worker leasing.
            </div>
          )}
        </section>

        {/* ============================================================== */}
        {/* PANEL D: Document Extraction (Real Text Extraction)            */}
        {/* ============================================================== */}
        <section className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col lg:col-span-2">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" />
              Panel D: Real Text Extraction &amp; Lifecycle
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={fetchDocument}
                disabled={!activeDocId || extractLoading}
                className="text-[11px] px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700"
              >
                {extractLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Fetch Content'}
              </button>
            </div>
          </div>

          {extractedDoc && extractedDoc.currentVersion ? (
            <div className="space-y-3 text-xs flex-1 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-950/60 rounded border border-slate-800 text-[11px] font-mono">
                <div>
                  <span className="text-slate-500">Title: </span>
                  <span className="text-white font-semibold">{extractedDoc.title}</span>
                </div>
                <div>
                  <span className="text-slate-500">Format: </span>
                  <span className="text-blue-400 uppercase">{extractedDoc.fileType}</span>
                </div>
                <div>
                  <span className="text-slate-500">Pages: </span>
                  <span className="text-purple-400">{extractedDoc.currentVersion.pageCount}</span>
                </div>
                <div>
                  <span className="text-slate-500">Status: </span>
                  <span className="text-emerald-400 font-semibold uppercase">{extractedDoc.currentVersion.status}</span>
                </div>
              </div>

              {/* Extracted Text Paragraph Viewer */}
              <div className="flex-1 min-h-[140px] max-h-[220px] overflow-y-auto bg-slate-950 p-3 rounded border border-slate-800 font-mono text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap select-text">
                {extractedDoc.currentVersion.fullText || (
                  <span className="text-slate-600 italic">Extraction in progress or no text found in file.</span>
                )}
              </div>

              {/* Authorized Download & Deletion Controls */}
              <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleDownload}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs rounded transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Authorized Download
                  </button>

                  <button
                    onClick={handleDelete}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/30 text-xs rounded transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Document
                  </button>
                </div>

                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-blue-400 hover:underline flex items-center gap-1"
                  >
                    Signed Download URL Generated <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {deleteStatus && <p className="text-[11px] text-red-400 font-mono">{deleteStatus}</p>}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Upload a valid PDF, DOCX, or TXT file to view real extracted text and page structures.
            </div>
          )}
        </section>

        {/* ============================================================== */}
        {/* PANEL F: API Response Inspector                                */}
        {/* ============================================================== */}
        <section className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col lg:col-span-3">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-400" />
              Panel F: API Response Inspector (Live Audit Stream)
            </h2>
            <button
              onClick={() => setApiLogs([])}
              className="text-[11px] px-2 py-0.5 text-slate-400 hover:text-white"
            >
              Clear Log
            </button>
          </div>

          <div className="space-y-2 max-h-[220px] overflow-y-auto font-mono text-[11px]">
            {apiLogs.length > 0 ? (
              apiLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2 bg-slate-950/80 rounded border border-slate-800/80 flex flex-col md:flex-row md:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{log.timestamp}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        log.method === 'POST'
                          ? 'bg-blue-500/20 text-blue-400'
                          : log.method === 'DELETE'
                          ? 'bg-red-500/20 text-red-400'
                          : 'bg-emerald-500/20 text-emerald-400'
                      }`}
                    >
                      {log.method}
                    </span>
                    <span className="text-slate-300 truncate max-w-[280px]">{log.url}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`font-semibold ${
                        log.status >= 200 && log.status < 300
                          ? 'text-emerald-400'
                          : log.status >= 400
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {log.status || 'ERR'}
                    </span>
                    <span className="text-slate-500">{log.durationMs}ms</span>
                    <span className="text-slate-600 truncate max-w-[100px]">{log.requestId}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-6 text-center text-xs text-slate-600">
                Awaiting API interactions. Every real network call will be logged here with HTTP code and duration.
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
