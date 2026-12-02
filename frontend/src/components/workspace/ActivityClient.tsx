'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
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
  History,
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
  if (s === 'running' || s === 'leased' || s.includes('extract') || s.includes('chunk') || s.includes('embed') || s.includes('process') || s.includes('analyz') || s.includes('compar') || s.includes('translat') || s.includes('summar') || s.includes('convert')) return 2;
  if (s.includes('valid')) return 1;
  return 0;
}

export const ActivityClient: React.FC = () => {
  const { refreshQuotas } = useWorkspace();

  const [jobs, setJobs] = useState<JobStatusResponse[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [cancellingJobId, setCancellingJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.jobs.list(statusFilter, 50, 0);
      setJobs(res.jobs || []);
      setTotalCount(res.total || (res.jobs || []).length);
    } catch (err: any) {
      console.warn('Failed to fetch activity jobs:', err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Live polling whenever any job is queued, leased, or running
  useEffect(() => {
    const hasRunning = jobs.some(
      (j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased'
    );
    if (!hasRunning) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.jobs.list(statusFilter, 50, 0);
        setJobs(res.jobs || []);
        setTotalCount(res.total || (res.jobs || []).length);
        const stillRunning = (res.jobs || []).some(
          (j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased'
        );
        if (!stillRunning) {
          await refreshQuotas();
        }
      } catch (err) {
        console.warn('Polling error:', err);
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [jobs, statusFilter, refreshQuotas]);

  const handleCancelJob = async (jobId: string) => {
    setCancellingJobId(jobId);
    setError(null);
    try {
      await api.jobs.cancel(jobId);
      await fetchJobs();
    } catch (err: any) {
      setError(err.message || 'Failed to cancel job');
    } finally {
      setCancellingJobId(null);
    }
  };

  const counts = useMemo(() => {
    const active = jobs.filter((j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased').length;
    const completed = jobs.filter((j) => j.status === 'completed' || j.status === 'succeeded').length;
    const failed = jobs.filter((j) => j.status === 'failed' || j.status === 'cancelled').length;
    return { all: totalCount || jobs.length, active, completed, failed };
  }, [jobs, totalCount]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased'),
    [jobs]
  );

  const groupedJobs = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const groups: { [key: string]: JobStatusResponse[] } = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };

    jobs.forEach((job) => {
      const created = new Date(job.createdAt);
      if (created >= today) groups.Today.push(job);
      else if (created >= yesterday) groups.Yesterday.push(job);
      else groups.Earlier.push(job);
    });

    return groups;
  }, [jobs]);

  const getJobTypeBadge = (jobType: string) => {
    switch (jobType) {
      case 'spreadsheet_analyze':
        return { label: 'Spreadsheet Analysis', color: 'bg-[#9D92F4]/20 text-[#1B1B1B]', icon: FileSpreadsheet };
      case 'file_convert':
        return { label: 'File Conversion', color: 'bg-[#85CDAE]/25 text-[#1B1B1B]', icon: FileCode };
      case 'report_generate':
        return { label: 'Evidence Report', color: 'bg-[#1B1B1B] text-white', icon: FileText };
      case 'document_translate':
      case 'translate_document':
        return { label: 'Translation', color: 'bg-[#FFF0ED] text-[#C63623]', icon: Activity };
      case 'document_summarize':
      case 'summarize_document':
        return { label: 'Summarization', color: 'bg-[#F4A938]/20 text-[#1B1B1B]', icon: Sparkles };
      case 'similarity_compare':
      case 'document_comparison':
        return { label: 'Document Comparison', color: 'bg-[#F0EFEB] text-[#1B1B1B]', icon: Layers };
      default:
        return { label: jobType.replace(/_/g, ' '), color: 'bg-[#F0EFEB] text-[#1B1B1B]', icon: FileText };
    }
  };

  const featuredJob = activeJobs[0] || null;
  const featuredStageIdx = featuredJob ? resolveStageIndex(featuredJob) : 0;
  const featuredPct = featuredJob ? (featuredJob.progressPct ?? featuredJob.progress?.percent ?? (featuredStageIdx + 1) * 20) : 0;

  return (
    <div className="p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6 pb-12">
      {/* Header & Filter Pills */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-[#1B1B1B]">
            Recent Activity
          </h1>

          <button
            type="button"
            onClick={fetchJobs}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-[#F0EFEB] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] transition-colors self-start sm:self-auto"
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
                className={`relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors border ${
                  active
                    ? 'text-white border-[#1B1B1B]'
                    : 'bg-white text-[#5C5B56] border-[#E6E4DF] hover:text-[#1B1B1B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activity-filter-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#1B1B1B] z-0"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
                <span
                  className={`relative z-10 px-1.5 py-0.2 rounded-full font-mono text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[#F0EFEB] text-[#5C5B56]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FFF0ED] border border-[#FF5A45]/30 flex items-center justify-between text-xs text-[#C63623]">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="underline font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {/* Featured Active Job Card with 5-Stage Horizontal Stepper */}
      {featuredJob && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="editorial-card p-6 space-y-5"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-heading font-bold text-[#1B1B1B]">
                {getJobTypeBadge(featuredJob.jobType).label} &middot; {featuredJob.stage || featuredJob.status} ({featuredPct}%)
              </h2>
              <p className="text-xs font-mono text-[#5C5B56]">
                {featuredJob.targetResource?.title || `Job ${featuredJob.id}`}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {featuredJob.targetResource?.url && (
                <Link
                  href={featuredJob.targetResource.url}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Open Workspace View</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => handleCancelJob(featuredJob.id)}
                disabled={cancellingJobId === featuredJob.id}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F6F5F0] hover:bg-[#FFF0ED] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] hover:text-[#C63623] transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel Job</span>
              </button>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-4">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C5B56]">
              <span>WORKER EXECUTION PIPELINE</span>
              <span className="font-mono text-[#1B1B1B] tabular-nums">{featuredPct}% Total Progress</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              {PIPELINE_STAGES.map((st, idx) => {
                const done = idx < featuredStageIdx;
                const current = idx === featuredStageIdx;
                return (
                  <div key={st.key} className="flex flex-col items-center gap-1.5">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                        done
                          ? 'bg-[#85CDAE]/30 text-[#1F7A54]'
                          : current
                          ? 'bg-[#9D92F4] text-white ring-4 ring-[#9D92F4]/25'
                          : 'bg-[#ECEAE2] text-[#7A7870]'
                      }`}
                    >
                      {done ? <Check className="w-4 h-4" /> : current ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : idx + 1}
                    </div>
                    <div className="text-[11px] font-semibold text-[#1B1B1B]">{st.label}</div>
                    <div className="text-[10px] text-[#5C5B56]">{st.sub}</div>
                  </div>
                );
              })}
            </div>

            <div className="relative h-2 w-full rounded-full bg-[#ECEAE2] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#85CDAE] via-[#FF5A45] to-[#9D92F4] transition-all duration-500 relative"
                style={{ width: `${Math.max(12, featuredPct)}%` }}
              >
                <span className="absolute inset-0 shimmer-bar" />
              </div>
            </div>

            {Boolean((featuredJob as unknown as { workerId?: string }).workerId) && (
              <div className="text-right text-[11px] font-mono text-[#7A7870]">
                Worker:{' '}
                <span className="font-semibold text-[#1B1B1B]">
                  {(featuredJob as unknown as { workerId?: string }).workerId}
                </span>
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* Secondary Active Jobs Strip (matching Html -> Body-2.png) */}
      {activeJobs.length > 1 && (
        <div className="space-y-2">
          {activeJobs.slice(1, 3).map((secJob) => {
            const secPct = secJob.progressPct ?? secJob.progress?.percent ?? (resolveStageIndex(secJob) + 1) * 20;
            const secBadge = getJobTypeBadge(secJob.jobType);
            return (
              <div
                key={secJob.id}
                className="p-4 rounded-[20px] bg-white border border-[#E6E4DF] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${secBadge.color}`}>
                    <Loader2 className="w-4 h-4 animate-spin" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#6355D8]">
                      ACTIVE {secBadge.label.toUpperCase()} &middot; #{secJob.id.slice(0, 8)}
                    </div>
                    <div className="text-xs font-semibold text-[#1B1B1B] truncate">
                      {secJob.targetResource?.title || secJob.stage || 'Processing'} &middot; {secPct}%
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-56 shrink-0">
                  <div className="flex-1 h-1.5 rounded-full bg-[#ECEAE2] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#9D92F4] transition-all duration-300"
                      style={{ width: `${Math.max(10, secPct)}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono font-bold text-[#6355D8] tabular-nums">{secPct}%</span>
                  <button
                    type="button"
                    onClick={() => handleCancelJob(secJob.id)}
                    aria-label="Cancel job"
                    className="p-1.5 rounded-full hover:bg-[#FFF0ED] text-[#5C5B56] hover:text-[#C63623] transition-colors"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && jobs.length === 0 && (
        <div className="space-y-3" aria-label="Loading recent activity">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-[22px] bg-white border border-[#E6E4DF] animate-pulse" />
          ))}
        </div>
      )}

      {/* Grouped Jobs Feed */}
      <div className="space-y-7">
        {(['Today', 'Yesterday', 'Earlier'] as const).map((groupTitle) => {
          const groupJobs = groupedJobs[groupTitle];
          if (!groupJobs || groupJobs.length === 0) return null;

          return (
            <div key={groupTitle} className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#1B1B1B]" />
                  <h3 className="text-xs font-heading font-bold text-[#1B1B1B]">{groupTitle}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#F0EFEB] text-[10px] font-mono text-[#5C5B56]">
                    {groupJobs.length} {groupJobs.length === 1 ? 'job' : 'jobs'}
                  </span>
                </div>
                <span className="text-[11px] text-[#7A7870]">Live PostgreSQL queue</span>
              </div>

              <div className="space-y-2.5">
                {groupJobs.map((job) => {
                  const badge = getJobTypeBadge(job.jobType);
                  const BadgeIcon = badge.icon;
                  const isRunning = job.status === 'queued' || job.status === 'running' || job.status === 'leased';
                  const isDone = job.status === 'completed' || job.status === 'succeeded';

                  return (
                    <div
                      key={job.id}
                      className="p-4 sm:p-5 rounded-[20px] bg-white border border-[#E6E4DF] shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4 hover:shadow-editorial transition-all"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${badge.color}`}>
                          <BadgeIcon className="w-4 h-4" />
                        </div>

                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-heading font-bold text-[#1B1B1B] truncate">
                              {badge.label} — {job.targetResource?.title || job.id.slice(0, 8)}
                            </span>

                            {isRunning ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#9D92F4]/20 text-[#1B1B1B] text-[10px] font-semibold">
                                <Loader2 className="w-3 h-3 animate-spin text-[#6355D8]" />
                                <span className="capitalize">{job.status}</span>
                              </span>
                            ) : isDone ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#85CDAE]/25 text-[#1F7A54] text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Completed</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF0ED] text-[#C63623] text-[10px] font-semibold">
                                <XCircle className="w-3 h-3" />
                                <span className="capitalize">{job.status}</span>
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#5C5B56]">
                            {job.stage || job.progress?.stage || 'Processed inside tenant-isolated worker'}
                            {job.durationMs !== undefined && job.durationMs !== null
                              ? ` · ${(job.durationMs / 1000).toFixed(2)}s duration`
                              : ''}
                            {` · ${new Date(job.createdAt).toLocaleTimeString()}`}
                          </p>

                          {job.errorMessage && (
                            <p className="text-xs text-[#C63623] font-medium">{job.errorMessage}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isRunning && (
                          <button
                            type="button"
                            onClick={() => handleCancelJob(job.id)}
                            disabled={cancellingJobId === job.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F6F5F0] hover:bg-[#FFF0ED] text-xs font-semibold text-[#C63623] transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}

                        {isDone && job.targetResource?.url && (
                          <Link
                            href={job.targetResource.url}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Open Result</span>
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {jobs.length === 0 && !loading && (
          <div className="editorial-card p-12 text-center space-y-3">
            <History className="w-8 h-8 text-[#7A7870] mx-auto" />
            <h3 className="text-base font-heading font-bold text-[#1B1B1B]">No Activity Logged Yet</h3>
            <p className="text-xs text-[#5C5B56] max-w-sm mx-auto">
              Upload a document, run a comparison, translate a passage, or audit an Excel workbook to inspect live jobs here.
            </p>
            <div className="pt-1">
              <Link
                href="/workspace"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B1B1B] text-white text-xs font-semibold"
              >
                <span>Open Ask Doc</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
