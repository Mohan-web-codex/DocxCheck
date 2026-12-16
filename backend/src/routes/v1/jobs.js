/**
 * DocxCheck - V1 Jobs Route Handler
 * Tracks asynchronous job status, progress units, error diagnostics, and cooperative cancellation.
 */

const express = require('express');
const { jobQueue } = require('../../services/jobQueue');
const { comparisonService } = require('../../services/comparisonService');
const { translationService } = require('../../services/translationService');
const { summarizationService } = require('../../services/summarizationService');

function createJobsRouter(authMiddleware) {
  const router = express.Router();

  /**
   * GET /api/v1/jobs
   * Lists jobs for caller's workspace with status filter and pagination.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const callerWorkspaceId = req.user?.workspaceId || req.user?.workspace_id;
      if (!callerWorkspaceId) {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN_WORKSPACE_ACCESS',
            message: 'Access denied: Workspace context is missing.',
            requestId: req.id,
          },
        });
      }

      const status = req.query.status || 'all';
      const limit = parseInt(req.query.limit, 10) || 20;
      const offset = parseInt(req.query.offset, 10) || 0;

      const jobs = await jobQueue.listJobs(callerWorkspaceId, { status, limit, offset });

      const mapped = jobs.map((job) => {
        let durationMs = null;
        if (job.createdAt && job.updatedAt && (job.status === 'succeeded' || job.status === 'completed' || job.status === 'failed')) {
          durationMs = Math.max(0, new Date(job.updatedAt).getTime() - new Date(job.createdAt).getTime());
        }

        // Determine target resource link
        let targetResource = null;
        const p = job.payload || {};
        if (job.jobType === 'document_ingest' && p.documentId) {
          targetResource = { type: 'document', id: p.documentId, url: `/workspace?doc=${p.documentId}`, title: p.filename };
        } else if (job.jobType === 'similarity_compare' && p.runId) {
          targetResource = { type: 'comparison', id: p.runId, url: `/workspace/compare?runId=${p.runId}`, title: 'Comparison Run' };
        } else if (job.jobType === 'document_translate' && p.translationId) {
          targetResource = { type: 'translation', id: p.translationId, url: `/workspace/translate?id=${p.translationId}`, title: 'Translation Job' };
        } else if (job.jobType === 'document_summarize' && p.summaryId) {
          targetResource = { type: 'summary', id: p.summaryId, url: `/workspace/summarize?id=${p.summaryId}`, title: 'Summary Run' };
        } else if (job.jobType === 'spreadsheet_analyze' && p.analysisId) {
          targetResource = { type: 'spreadsheet_analysis', id: p.analysisId, url: `/workspace/excel?id=${p.analysisId}`, title: p.filename || 'Spreadsheet Analysis' };
        } else if (job.jobType === 'file_convert' && p.conversionJobId) {
          targetResource = { type: 'conversion', id: p.conversionJobId, url: `/workspace/converter?id=${p.conversionJobId}`, title: p.filename || 'Converted File' };
        }

        return {
          id: job.id,
          jobType: job.jobType,
          status: job.status,
          stage: job.currentStage || job.status,
          attemptCount: job.attemptCount,
          maxAttempts: job.maxAttempts,
          totalUnits: job.totalUnits,
          completedUnits: job.completedUnits,
          progressPct: job.totalUnits ? Math.round((job.completedUnits / job.totalUnits) * 100) : null,
          result: job.resultMetadata || {},
          errorMessage: job.errorMessage,
          errorCode: job.errorCode,
          durationMs,
          targetResource,
          createdAt: job.createdAt,
          updatedAt: job.updatedAt,
        };
      });

      res.json({
        success: true,
        data: {
          jobs: mapped,
          count: mapped.length,
          statusFilter: status,
          limit,
          offset,
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/jobs/:id
   * Queries job state, stage, retry count, and outcome.
   */
  router.get('/:id', authMiddleware, async (req, res, next) => {
    try {
      const job = await jobQueue.getJob(req.params.id);

      if (!job) {
        return res.status(404).json({
          error: {
            code: 'JOB_NOT_FOUND',
            message: `Processing job ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      // Verify workspace ownership (Fail-closed: requires matching authenticated workspace and job workspace)
      const jobWorkspaceId = job.workspaceId || job.workspace_id;
      const callerWorkspaceId = req.user?.workspaceId || req.user?.workspace_id;

      if (!jobWorkspaceId || !callerWorkspaceId || jobWorkspaceId !== callerWorkspaceId) {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN_WORKSPACE_ACCESS',
            message: 'Access denied: Job belongs to another workspace or workspace context is missing.',
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: {
          job: {
            id: job.id,
            jobType: job.jobType,
            status: job.status,
            stage: job.currentStage || job.status,
            attemptCount: job.attemptCount,
            maxAttempts: job.maxAttempts,
            totalUnits: job.totalUnits,
            completedUnits: job.completedUnits,
            progressPct: job.totalUnits ? Math.round((job.completedUnits / job.totalUnits) * 100) : null,
            result: job.resultMetadata || {},
            errorMessage: job.errorMessage,
            errorCode: job.errorCode,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
          },
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/jobs/:id/cancel
   * Cooperatively halts a queued or running job.
   */
  router.post('/:id/cancel', authMiddleware, async (req, res, next) => {
    try {
      const existingJob = await jobQueue.getJob(req.params.id);
      if (!existingJob) {
        return res.status(404).json({
          error: {
            code: 'JOB_NOT_FOUND',
            message: 'Job not found.',
            requestId: req.id,
          },
        });
      }

      // Verify workspace ownership (Fail-closed: requires matching authenticated workspace and job workspace)
      const jobWorkspaceId = existingJob.workspaceId || existingJob.workspace_id;
      const callerWorkspaceId = req.user?.workspaceId || req.user?.workspace_id;

      if (!jobWorkspaceId || !callerWorkspaceId || jobWorkspaceId !== callerWorkspaceId) {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN_WORKSPACE_ACCESS',
            message: 'Access denied: Job belongs to another workspace or workspace context is missing.',
            requestId: req.id,
          },
        });
      }

      const outcome = await jobQueue.cancel(req.params.id, 'User requested cancellation');

      if (!outcome) {
        return res.status(404).json({
          error: {
            code: 'JOB_NOT_FOUND',
            message: 'Job not found.',
            requestId: req.id,
          },
        });
      }

      if (!outcome.success) {
        return res.status(409).json({
          error: {
            code: 'JOB_CANCEL_CONFLICT',
            message: outcome.message,
            requestId: req.id,
          },
        });
      }

      if (outcome.job?.jobType === 'similarity_compare' && outcome.job?.payload?.runId) {
        await comparisonService.markCancelled(outcome.job.payload.runId, callerWorkspaceId).catch(() => {});
      } else if (outcome.job?.jobType === 'document_translate' && outcome.job?.payload?.translationId) {
        await translationService.markCancelled(outcome.job.payload.translationId, callerWorkspaceId).catch(() => {});
      } else if (outcome.job?.jobType === 'document_summarize' && outcome.job?.payload?.summaryId) {
        await summarizationService.markCancelled(outcome.job.payload.summaryId, callerWorkspaceId).catch(() => {});
      }

      res.json({
        success: true,
        data: {
          job: outcome.job,
          message: 'Job cancelled successfully.',
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/jobs/drain
   * Wakes the embedded worker immediately so queued jobs execute without polling delay.
   */
  router.post('/drain', authMiddleware, async (req, res) => {
    jobQueue.notifyEnqueue();
    res.json({
      success: true,
      data: { woken: true },
      meta: {
        requestId: req.id,
        timestamp: new Date().toISOString(),
      },
    });
  });

  return router;
}

module.exports = { createJobsRouter };
