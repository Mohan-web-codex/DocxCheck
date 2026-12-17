'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api, JobStatusResponse } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const PIPELINE_STAGES = [
  { key: 'queued', label: '1. Queued', sub: 'Enqueued' },
  { key: 'validating', label: '2. Validating', sub: 'Integrity & RLS' },
  { key: 'processing', label: '3. Processing', sub: 'Worker Engine' },
  { key: 'finalizing', label: '4. Finalizing', sub: 'Writing Artifacts' },
  { key: 'completed', label: '5. Completed', sub: 'Ready' },
];

function resolveStageIndex(job: JobStatusResponse): number {
  const s = String(job.stage || job.status || '').toLowerCase();
  if (s === 'succeeded' || s === 'completed') return 4;
  if (s.includes('final')) return 3;
  if (s === 'running' || s === 'leased' || /extract|chunk|embed|process|analyz|compar|translat|summar|convert/.test(s)) return 2;
  if (s.includes('valid')) return 1;
  return 0;
}

export const ActivityClient: React.FC = () => {
  const { refreshQuotas } = useWorkspace();
  const [jobs, setJobs] = useState<JobStatusResponse[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [cancellingJobId, setCancellingJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.jobs.list(statusFilter, 50, 0);
      setJobs(res.jobs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load activity');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased');
    if (!hasRunning) return;
    const interval = setInterval(async () => {
      try {
        const res = await api.jobs.list(statusFilter, 50, 0);
        setJobs(res.jobs || []);
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [jobs, statusFilter]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased'),
    [jobs]
  );

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let failed = 0;
    for (const j of jobs) {
      if (j.status === 'queued' || j.status === 'running' || j.status === 'leased') active++;
      else if (j.status === 'completed' || j.status === 'succeeded') completed++;
      else failed++;
    }
    return { all: jobs.length, active, completed, failed };
  }, [jobs]);

  const groupedJobs = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);

    const groups: Record<'Today' | 'Yesterday' | 'Earlier', JobStatusResponse[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const j of jobs) {
      const d = j.createdAt ? new Date(j.createdAt) : new Date();
      if (d >= todayStart) groups.Today.push(j);
      else if (d >= yesterdayStart) groups.Yesterday.push(j);
      else groups.Earlier.push(j);
    }
    return groups;
  }, [jobs]);

  const handleCancelJob = async (jobId: string) => {
    setCancellingJobId(jobId);
    try {
      await api.jobs.cancel(jobId);
      await fetchJobs();
      await refreshQuotas();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setCancellingJobId(null);
    }
  };

  const getBadge = (jobType: string) => {
    switch (jobType) {
      case 'spreadsheet_analyze':
        return { label: 'Spreadsheet Analysis', color: 'bg-[#EFF4F8] text-[#141413]', icon: FileSpreadsheet };
      case 'file_convert':
        return { label: 'File Conversion', color: 'bg-[#EEF6F1] text-[#1F6E43]', icon: FileCode };
      case 'document_translate':
        return { label: 'Translation', color: 'bg-[#FDF2F0] text-[#D9381E]', icon: Activity };
      case 'document_summarize':
        return { label: 'Summarization', color: 'bg-[#FEF6EE] text-[#B45309]', icon: Sparkles };
      case 'similarity_compare':
        return { label: 'Document Comparison', color: 'bg-[#F3F0E8] text-[#141413]', icon: Layers };
      default:
        return { label: jobType.replace(/_/g, ' '), color: 'bg-[#F3F0E8] text-[#141413]', icon: FileText };
    }
  };

  const featuredJob = activeJobs[0] || null;
  const featuredStageIdx = featuredJob ? resolveStageIndex(featuredJob) : 0;
  const featuredPct = featuredJob ? (featuredJob.progressPct ?? featuredJob.progress?.percent ?? (featuredStageIdx + 1) * 20) : 0;

  return (
    <div className="p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6 pb-12">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-[#141413]">Recent Activity</h1>
          <button
            type="button"
            onClick={fetchJobs}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-[#F3F0E8] border border-[#E6E2D8] text-xs font-semibold text-[#141413] transition-colors self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'All Jobs', count: counts.all },
            { id: 'running', label: 'Running', count: counts.active },
            { id: 'completed', label: 'Completed', count: counts.completed },
            { id: 'failed', label: 'Failed / Cancelled', count: counts.failed },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors border ${
                  active ? 'bg-[#141413] text-white border-[#141413]' : 'bg-white text-[#57534E] border-[#E6E2D8] hover:text-[#141413]'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 rounded-full font-mono text-[10px] tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-[#F3F0E8] text-[#57534E]'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FDF2F0] border border-[#F5C6BE] flex items-center justify-between text-xs text-[#D9381E]">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="underline font-semibold">Dismiss</button>
        </div>
      )}

      {featuredJob && (
        <div className="editorial-card p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-heading font-bold text-[#141413]">
                {getBadge(featuredJob.jobType).label} &middot; {featuredJob.stage || featuredJob.status} ({featuredPct}%)
              </h2>
              <p className="text-xs font-mono text-[#57534E]">{featuredJob.targetResource?.title || `Job ${featuredJob.id}`}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {featuredJob.targetResource?.url && (
                <Link
                  href={featuredJob.targetResource.url}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#141413] text-white text-xs font-semibold"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Open View</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => handleCancelJob(featuredJob.id)}
                disabled={cancellingJobId === featuredJob.id}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F3F0E8] hover:bg-[#FDF2F0] border border-[#E6E2D8] text-xs font-semibold text-[#141413] hover:text-[#D9381E]"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel Job</span>
              </button>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#FBF9F5] border border-[#E6E2D8] space-y-4">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#57534E]">
              <span>VECTOR MATRIX ALIGNMENT PIPELINE</span>
              <span className="font-mono text-[#141413] tabular-nums">{featuredPct}% Total Progress</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              {PIPELINE_STAGES.map((st, idx) => {
                const done = idx < featuredStageIdx;
                const current = idx === featuredStageIdx;
                return (
                  <div key={st.key} className="flex flex-col items-center gap-1.5">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                        done
                          ? 'bg-[#EEF6F1] text-[#1F6E43]'
                          : current
                            ? 'bg-[#B45309] text-white ring-4 ring-[#B45309]/20'
                            : 'bg-[#F3F0E8] text-[#57534E]'
                      }`}
                    >
                      {done ? <Check className="w-4 h-4" /> : current ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : idx + 1}
                    </div>
                    <div className="text-[11px] font-semibold text-[#141413]">{st.label}</div>
                    <div className="text-[10px] text-[#57534E]">{st.sub}</div>
                  </div>
                );
              })}
            </div>
            <div className="relative h-2 w-full rounded-full bg-[#F3F0E8] overflow-hidden">
              <div className="relative h-full rounded-full bg-[#1F6E43] transition-all duration-300 overflow-hidden" style={{ width: `${Math.max(12, featuredPct)}%` }}>
                <div className="absolute inset-0 pipe-shimmer" />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeJobs.length > 1 && (
        <div className="space-y-2">
          {activeJobs.slice(1, 3).map((secJob) => {
            const secPct = secJob.progressPct ?? secJob.progress?.percent ?? (resolveStageIndex(secJob) + 1) * 20;
            const secBadge = getBadge(secJob.jobType);
            return (
              <div key={secJob.id} className="p-4 rounded-2xl bg-white border border-[#E6E2D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${secBadge.color}`}>
                    <Loader2 className="w-4 h-4 animate-spin" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#3B5978]">
                      ACTIVE {secBadge.label.toUpperCase()} &middot; #{secJob.id.slice(0, 8)}
                    </div>
                    <div className="text-xs font-semibold text-[#141413] truncate">
                      {secJob.targetResource?.title || secJob.stage || 'Processing'} &middot; {secPct}%
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-56 shrink-0">
                  <div className="flex-1 h-1.5 rounded-full bg-[#F3F0E8] overflow-hidden">
                    <div className="h-full rounded-full bg-[#3B5978]" style={{ width: `${Math.max(10, secPct)}%` }} />
                  </div>
                  <span className="text-xs font-mono font-bold text-[#3B5978] tabular-nums">{secPct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(['Today', 'Yesterday', 'Earlier'] as const).map((groupTitle) => {
        const groupJobs = groupedJobs[groupTitle];
        if (!groupJobs || groupJobs.length === 0) return null;
        return (
          <div key={groupTitle} className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#141413]" />
                <h3 className="text-xs font-heading font-bold text-[#141413]">{groupTitle}</h3>
                <span className="px-2 py-0.5 rounded-full bg-[#F3F0E8] text-[10px] font-mono text-[#57534E]">
                  {groupJobs.length} {groupJobs.length === 1 ? 'job' : 'jobs'}
                </span>
              </div>
              <span className="text-[11px] text-[#57534E]">Live PostgreSQL queue</span>
            </div>
            <div className="space-y-2.5">
              {groupJobs.map((job) => {
                const badge = getBadge(job.jobType);
                const BadgeIcon = badge.icon;
                const isRunning = job.status === 'queued' || job.status === 'running' || job.status === 'leased';
                const isDone = job.status === 'completed' || job.status === 'succeeded';
                return (
                  <div key={job.id} className="p-4 rounded-2xl bg-white border border-[#E6E2D8] flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${badge.color}`}>
                        <BadgeIcon className="w-4 h-4" />
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-heading font-bold text-[#141413] truncate">
                            {badge.label} &mdash; {job.targetResource?.title || job.id.slice(0, 8)}
                          </span>
                          {isRunning ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EFF4F8] text-[#3B5978] text-[10px] font-semibold">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>{job.status}</span>
                            </span>
                          ) : isDone ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF6F1] text-[#1F6E43] text-[10px] font-semibold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Completed</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FDF2F0] text-[#D9381E] text-[10px] font-semibold">
                              <XCircle className="w-3 h-3" />
                              <span>{job.status}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[#57534E]">
                          Job #{job.id.slice(0, 8)} &middot; Stage: {job.stage || job.status}
                        </div>
                      </div>
                    </div>
                    {job.targetResource?.url && (
                      <Link
                        href={job.targetResource.url}
                        className="px-3.5 py-1.5 rounded-full bg-[#F3F0E8] hover:bg-[#141413] hover:text-white text-xs font-semibold text-[#141413] transition-colors shrink-0 self-start md:self-auto"
                      >
                        Open Result &rarr;
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
