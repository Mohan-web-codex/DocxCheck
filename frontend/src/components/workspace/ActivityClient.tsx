'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  Layers,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api, ApiError, JobStatusResponse } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const ActivityClient: React.FC = () => {
  const { user, workspace, refreshQuotas } = useWorkspace();
  const isGuest = user?.isAnonymous || workspace?.isGuestWorkspace;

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
      setTotalCount(res.total || 0);
    } catch (err: any) {
      console.warn('Failed to fetch activity jobs:', err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Periodic polling when any job is queued or running
  useEffect(() => {
    const hasRunning = jobs.some(
      (j) => j.status === 'queued' || j.status === 'running' || j.status === 'leased'
    );
    if (!hasRunning) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.jobs.list(statusFilter, 50, 0);
        setJobs(res.jobs || []);
        setTotalCount(res.total || 0);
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

  // Group jobs by date (Today, Yesterday, Earlier)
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
      if (created >= today) {
        groups.Today.push(job);
      } else if (created >= yesterday) {
        groups.Yesterday.push(job);
      } else {
        groups.Earlier.push(job);
      }
    });

    return groups;
  }, [jobs]);

  const getJobTypeBadge = (jobType: string) => {
    switch (jobType) {
      case 'spreadsheet_analyze':
        return { label: 'Spreadsheet Analysis', color: 'bg-[#9D92F4]/20 text-[#1B1B1B]', icon: FileSpreadsheet };
      case 'file_convert':
        return { label: 'File Conversion', color: 'bg-[#85CDAE]/20 text-[#1B1B1B]', icon: FileCode };
      case 'report_generate':
        return { label: 'Evidence Report', color: 'bg-[#1B1B1B] text-white', icon: FileText };
      case 'translate_document':
        return { label: 'Translation', color: 'bg-[#FF5A45]/15 text-[#FF5A45]', icon: Activity };
      case 'summarize_document':
        return { label: 'Summarization', color: 'bg-[#EAB308]/20 text-[#1B1B1B]', icon: Sparkles };
      case 'document_comparison':
        return { label: 'Document Comparison', color: 'bg-[#F0EFEB] text-[#1B1B1B]', icon: Layers };
      default:
        return { label: jobType.replace('_', ' '), color: 'bg-[#F0EFEB] text-[#1B1B1B]', icon: Activity };
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0EFEB] text-[#1B1B1B]">
              <History className="w-5 h-5 text-[#FF5A45]" />
            </span>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#1B1B1B] font-display">
              Workspace Activity & Task Queue
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#1B1B1B]/70">
            Real-time execution log of comparisons, translations, spreadsheet audits, and conversions.
          </p>
        </div>

        <button
          onClick={fetchJobs}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF9F5] border border-black/10 text-xs font-semibold text-[#1B1B1B] shadow-2xs transition-colors self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Guest Retention Notice */}
      {isGuest && (
        <div className="p-4 rounded-2xl bg-[#EAB308]/15 border border-[#EAB308]/30 flex items-start gap-3 text-xs text-[#1B1B1B]">
          <Clock className="w-4 h-4 shrink-0 text-[#EAB308] mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold">24-Hour Guest Workspace Retention:</span>
            <p className="text-[#1B1B1B]/70">
              Tasks and artifacts executed in guest workspaces are automatically cleaned after 24 hours. Sign in or link an account to retain continuous audit trails.
            </p>
          </div>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FF5A45]/10 border border-[#FF5A45]/30 flex items-start justify-between gap-3 text-sm text-[#FF5A45]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-xs underline hover:opacity-80">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-black/10 pb-3 overflow-x-auto text-xs">
        {[
          { id: 'all', label: 'All Activity' },
          { id: 'running', label: 'Active / Queued' },
          { id: 'completed', label: 'Completed' },
          { id: 'failed', label: 'Failed / Cancelled' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setStatusFilter(tab.id)}
            className={`px-4 py-2 rounded-xl font-semibold transition-all whitespace-nowrap ${
              statusFilter === tab.id
                ? 'bg-[#1B1B1B] text-white shadow-sm'
                : 'bg-white text-[#1B1B1B]/70 hover:bg-[#F0EFEB]'
            }`}
          >
            {tab.label}
          </button>
        ))}
        <span className="ml-auto text-xs font-mono text-[#1B1B1B]/40 hidden sm:inline">
          {totalCount} Total Jobs
        </span>
      </div>

      {/* Grouped Jobs Feed */}
      <div className="space-y-8">
        {(['Today', 'Yesterday', 'Earlier'] as const).map((groupTitle) => {
          const groupJobs = groupedJobs[groupTitle];
          if (!groupJobs || groupJobs.length === 0) return null;

          return (
            <div key={groupTitle} className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B1B1B]/50 font-mono">
                {groupTitle}
              </h3>

              <div className="space-y-3">
                {groupJobs.map((job) => {
                  const badge = getJobTypeBadge(job.jobType);
                  const BadgeIcon = badge.icon;
                  const isRunning = job.status === 'queued' || job.status === 'running' || job.status === 'leased';
                  const isDone = job.status === 'completed' || job.status === 'succeeded';
                  const isFailed = job.status === 'failed' || job.status === 'cancelled';

                  return (
                    <div
                      key={job.id}
                      className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-black/15 transition-all"
                    >
                      {/* Left: Job Info */}
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badge.color}`}
                          >
                            <BadgeIcon className="w-3.5 h-3.5" />
                            <span>{badge.label}</span>
                          </span>

                          <span className="font-mono text-[11px] text-[#1B1B1B]/40">
                            ID: {job.id.slice(0, 8)}
                          </span>

                          {/* Status Badge */}
                          {isRunning ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#9D92F4]/20 text-[#1B1B1B] text-[11px] font-semibold">
                              <Loader2 className="w-3 h-3 animate-spin text-[#9D92F4]" />
                              <span className="capitalize">{job.status}</span>
                            </span>
                          ) : isDone ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#85CDAE]/20 text-[#1B1B1B] text-[11px] font-semibold">
                              <Check className="w-3 h-3 text-[#85CDAE]" />
                              <span>Completed</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF5A45]/20 text-[#FF5A45] text-[11px] font-semibold">
                              <XCircle className="w-3 h-3" />
                              <span className="capitalize">{job.status}</span>
                            </span>
                          )}
                        </div>

                        {/* Stage / Progress / Message */}
                        <div className="text-sm font-semibold text-[#1B1B1B] flex items-center gap-2">
                          <span>{job.stage || job.progress?.stage || job.targetResource?.title || 'Processing task'}</span>
                          {(job.progressPct ?? job.progress?.percent) !== undefined && (
                            <span className="text-xs font-mono text-[#1B1B1B]/50">
                              ({job.progressPct ?? job.progress?.percent}%)
                            </span>
                          )}
                        </div>

                        {job.errorMessage && (
                          <p className="text-xs text-[#FF5A45]">{job.errorMessage}</p>
                        )}

                        <div className="flex items-center gap-3 text-[11px] text-[#1B1B1B]/50 font-mono">
                          <span>Created: {new Date(job.createdAt).toLocaleTimeString()}</span>
                          {job.durationMs !== undefined && job.durationMs !== null && (
                            <>
                              <span>·</span>
                              <span>Duration: {(job.durationMs / 1000).toFixed(2)}s</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        {isRunning && (
                          <button
                            onClick={() => handleCancelJob(job.id)}
                            disabled={cancellingJobId === job.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F0EFEB] hover:bg-[#FF5A45]/10 text-xs font-semibold text-[#FF5A45] transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}

                        {isDone && job.targetResource?.url && (
                          <Link
                            href={job.targetResource.url}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold shadow-2xs transition-all"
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
          <div className="p-12 text-center rounded-[22px] bg-white border border-black/5 space-y-3">
            <History className="w-8 h-8 text-[#1B1B1B]/30 mx-auto" />
            <h3 className="text-base font-bold text-[#1B1B1B] font-display">No Activity Logged</h3>
            <p className="text-xs text-[#1B1B1B]/60 max-w-sm mx-auto">
              No tasks have been queued or run yet in this workspace. Run a comparison, translation, spreadsheet audit, or file conversion.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
