/**
 * DocxCheck - V1 Summaries API Routes (/api/v1/summaries)
 * Single and multi-document structured summarization with workspace isolation,
 * guest 2-doc tier limits, atomic daily quota reservation, cited findings, and exports.
 */

const express = require('express');
const { summarizationService } = require('../../services/summarizationService');
const { jobQueue } = require('../../services/jobQueue');
const { quotaEngine } = require('../../services/quotaEngine');
const { antiAbuseService } = require('../../services/antiAbuse');

function createSummariesRouter(authMiddleware) {
  const router = express.Router();
  router.use(authMiddleware);

  // POST /api/v1/summaries - Verify ownership, scope, and quota; create run & enqueue job
  router.post('/', async (req, res, next) => {
    let quotaReserved = false;
    const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

    try {
      const body = req.body || {};
      const documentIds = Array.isArray(body.documentIds)
        ? body.documentIds
        : (body.documentId ? [body.documentId] : []);
      const style = body.style || (documentIds.length > 1 ? 'multi_doc_synthesis' : 'executive');
      const lengthPreset = body.lengthPreset || 'balanced';
      const outputLanguage = body.outputLanguage || 'en';

      // 1. Validate request format BEFORE quota checks
      const clean = summarizationService.validateRequest({
        documentIds,
        style,
        lengthPreset,
        outputLanguage,
      });

      // 2. Network burst & Turnstile check
      const clientIp = antiAbuseService.extractClientIp(req);
      let risk;
      try {
        risk = antiAbuseService.inspectNetworkRisk(clientIp);
      } catch (burstErr) {
        return res.status(429).json({
          error: {
            code: burstErr.code || 'NETWORK_BURST_EXCEEDED',
            message: burstErr.message,
            requestId: req.id,
          },
        });
      }

      if (risk.requiresTurnstile) {
        const token = body.turnstileToken || req.header('x-turnstile-token');
        if (!token) {
          return res.status(403).json({
            error: {
              code: 'BOT_CHALLENGE_REQUIRED',
              message: 'Suspicious network burst detected. Turnstile verification required.',
              requestId: req.id,
            },
          });
        }
        const verified = await antiAbuseService.verifyTurnstileToken(token, clientIp);
        if (!verified.success) {
          return res.status(403).json({
            error: {
              code: 'BOT_CHALLENGE_FAILED',
              message: verified.error || 'Turnstile verification failed.',
              requestId: req.id,
            },
          });
        }
      }

      // 3. Verify EVERY requested document belongs to caller's workspace (fail closed)
      await summarizationService.resolveAuthorizedDocuments(req.user.workspaceId, clean.documentIds);

      // 4. Enforce guest max 2 docs per summary -> HTTP 403 TIER_LIMIT_EXCEEDED + upgradePrompt: true
      try {
        quotaEngine.enforceSummaryScope(tier, { docCount: clean.documentIds.length });
      } catch (tierErr) {
        return res.status(tierErr.statusCode || 403).json({
          error: {
            code: tierErr.code || 'TIER_LIMIT_EXCEEDED',
            message: tierErr.message,
            limit: tierErr.limit,
            upgradePrompt: Boolean(tierErr.upgradePrompt ?? tierErr.upgradeRequired),
            upgradeRequired: Boolean(tierErr.upgradeRequired),
            requestId: req.id,
          },
        });
      }

      // 5. Atomic daily quota reservation (2/day guest, 30/day registered)
      let quotaResult;
      try {
        quotaResult = await quotaEngine.enforceQuota(req.user.id, tier, 'summaries', 1);
        quotaReserved = true;
      } catch (quotaErr) {
        return res.status(429).json({
          error: {
            code: 'QUOTA_EXCEEDED',
            resource: 'summaries',
            limit: quotaErr.limit,
            used: quotaErr.current,
            resetAt: quotaErr.resetAt,
            upgradePrompt: Boolean(quotaErr.upgradeRequired),
            upgradeRequired: Boolean(quotaErr.upgradeRequired),
            message: quotaErr.message,
            requestId: req.id,
          },
        });
      }

      // 6. Create summary run and enqueue worker job
      const run = await summarizationService.createSummaryRun(req.user.workspaceId, {
        documentIds: clean.documentIds,
        style: clean.style,
        lengthPreset: clean.lengthPreset,
        outputLanguage: clean.outputLanguage,
      });

      const { job } = await jobQueue.enqueue(
        req.user.workspaceId,
        'document_summarize',
        {
          summaryId: run.id,
          workspaceId: req.user.workspaceId,
          documentIds: run.documentIds,
          style: run.style,
        },
        {
          userId: req.user.id,
          idempotencyKey: body.idempotencyKey || `sum_${run.id}`,
        }
      );

      await summarizationService.attachJobId(run.id, req.user.workspaceId, job.id);

      return res.status(202).json({
        success: true,
        summaryId: run.id,
        jobId: job.id,
        status: 'queued',
        data: {
          summaryId: run.id,
          jobId: job.id,
          status: 'queued',
          summary: run,
          job: {
            id: job.id,
            jobType: job.jobType,
            status: job.status,
            stage: job.currentStage || 'queued',
            createdAt: job.createdAt,
          },
        },
        meta: {
          requestId: req.id,
          quotaRemaining: quotaResult?.remaining ?? null,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      if (quotaReserved) {
        await quotaEngine.releaseQuota(req.user.id, 'summaries', 1).catch(() => {});
      }
      if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({
          error: {
            code: err.code || 'SUMMARY_ERROR',
            message: err.message,
            requestId: req.id,
          },
        });
      }
      next(err);
    }
  });

  // GET /api/v1/summaries - List workspace summaries (paginated, newest first)
  router.get('/', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
      const result = await summarizationService.listSummaryRuns(req.user.workspaceId, { limit, offset });

      res.json({
        success: true,
        data: {
          summaries: result.summaries,
          total: result.total,
          limit,
          offset,
        },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/summaries/:id - Return structured summary, verified citations & job status
  router.get('/:id', async (req, res, next) => {
    try {
      const summary = await summarizationService.getSummaryRun(req.params.id, req.user.workspaceId);
      if (!summary) {
        return res.status(404).json({
          error: {
            code: 'SUMMARY_NOT_FOUND',
            message: `Summary run ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      let jobStatus = null;
      if (summary.jobId) {
        const job = await jobQueue.getJob(summary.jobId);
        if (job && job.workspaceId === req.user.workspaceId) {
          jobStatus = {
            id: job.id,
            status: job.status,
            stage: job.currentStage || job.status,
            errorCode: job.errorCode || null,
            errorMessage: job.errorMessage || null,
            updatedAt: job.updatedAt,
          };
        }
      }

      res.json({
        success: true,
        data: {
          summary,
          job: jobStatus,
        },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      if (err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({
          error: { code: err.code, message: err.message, requestId: req.id },
        });
      }
      next(err);
    }
  });

  // GET /api/v1/summaries/:id/export?format=md|json|txt
  router.get('/:id/export', async (req, res, next) => {
    try {
      const format = String(req.query.format || 'md').toLowerCase();
      if (!['md', 'markdown', 'json', 'txt'].includes(format)) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Supported export formats: md, json, txt.',
            requestId: req.id,
          },
        });
      }

      const exported = await summarizationService.exportSummary(req.params.id, req.user.workspaceId, format);
      const buf = Buffer.isBuffer(exported.body) ? exported.body : Buffer.from(String(exported.body || ''), 'utf8');
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    } catch (err) {
      if (err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({
          error: { code: err.code, message: err.message, requestId: req.id },
        });
      }
      next(err);
    }
  });

  return router;
}

module.exports = { createSummariesRouter };
