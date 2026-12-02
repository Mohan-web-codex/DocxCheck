/**
 * DocxCheck - V1 Comparisons API Routes (/api/v1/comparisons)
 * Hybrid similarity & version-diff engine endpoints with strict workspace
 * isolation, tier limit enforcement, atomic daily quota reservation,
 * durable job queueing, match evidence pagination, and report export.
 */

const express = require('express');
const { comparisonService, normalizeMode } = require('../../services/comparisonService');
const { jobQueue } = require('../../services/jobQueue');
const { quotaEngine } = require('../../services/quotaEngine');
const { antiAbuseService } = require('../../services/antiAbuse');

const VALID_MATCH_TYPES = new Set(['exact', 'near_exact', 'semantic', 'modified']);

function normalizeArrayInput(...candidates) {
  const out = [];
  for (const cand of candidates) {
    if (Array.isArray(cand)) {
      for (const item of cand) {
        if (typeof item === 'string' && item.trim()) out.push(item.trim());
      }
    } else if (typeof cand === 'string' && cand.trim()) {
      out.push(cand.trim());
    }
  }
  return Array.from(new Set(out));
}

function createComparisonsRouter(authMiddleware) {
  const router = express.Router();
  router.use(authMiddleware);

  // POST /api/v1/comparisons - Validate, check quotas, create run, enqueue worker job
  router.post('/', async (req, res, next) => {
    let quotaReserved = false;
    const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

    try {
      const body = req.body || {};
      const mode = normalizeMode(body.mode || body.comparisonType || 'one_to_one');

      const sourceDocumentIds = normalizeArrayInput(body.sourceDocumentIds, body.sourceDocumentId);
      const targetDocumentIds = normalizeArrayInput(body.targetDocumentIds, body.targetDocumentId);
      const sourceVersionIds = normalizeArrayInput(body.sourceVersionIds, body.sourceDocVersionIds, body.sourceDocVersionId);
      const targetVersionIds = normalizeArrayInput(body.targetVersionIds, body.targetDocVersionIds, body.targetDocVersionId);

      // 1. Validate non-empty inputs before quota reservation
      if (
        (sourceDocumentIds.length === 0 && sourceVersionIds.length === 0) ||
        (targetDocumentIds.length === 0 && targetVersionIds.length === 0)
      ) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'sourceDocumentIds/sourceVersionIds and targetDocumentIds/targetVersionIds are required.',
            requestId: req.id,
          },
        });
      }

      // 2. Network burst & optional Turnstile bot guard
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

      // 3. Verify EVERY requested document/version belongs to caller's workspace (fail closed)
      const resolved = await comparisonService.resolveInputs(req.user.workspaceId, {
        mode,
        sourceDocumentIds,
        targetDocumentIds,
        sourceVersionIds,
        targetVersionIds,
      });

      // 4. Enforce tier scope ceiling (guest max 2 docs & 1:1 / version_diff / cross_language single pair)
      try {
        quotaEngine.enforceComparisonScope(tier, {
          mode: resolved.mode,
          docCount: resolved.uniqueDocumentCount,
        });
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

      // 5. Atomic daily quota reservation (2/day guest, 25/day registered)
      let quotaResult;
      try {
        quotaResult = await quotaEngine.enforceQuota(req.user.id, tier, 'comparisons', 1);
        quotaReserved = true;
      } catch (quotaErr) {
        return res.status(429).json({
          error: {
            code: 'QUOTA_EXCEEDED',
            resource: 'comparisons',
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

      // 6. Create comparison run record & enqueue durable worker job
      const run = await comparisonService.createRun(req.user.workspaceId, {
        mode: resolved.mode,
        sourceVersionIds: resolved.sourceVersions.map((v) => v.versionId),
        targetVersionIds: resolved.targetVersions.map((v) => v.versionId),
        settings: body.settings && typeof body.settings === 'object' ? body.settings : {},
        resolvedMetadata: {
          sources: resolved.sourceVersions.map((v) => ({
            documentId: v.documentId,
            versionId: v.versionId,
            title: v.title,
          })),
          targets: resolved.targetVersions.map((v) => ({
            documentId: v.documentId,
            versionId: v.versionId,
            title: v.title,
          })),
        },
      });

      const { job } = await jobQueue.enqueue(
        req.user.workspaceId,
        'similarity_compare',
        {
          runId: run.id,
          workspaceId: req.user.workspaceId,
          mode: resolved.mode,
          sourceVersionIds: run.sourceVersionIds,
          targetVersionIds: run.targetVersionIds,
        },
        {
          userId: req.user.id,
          idempotencyKey: body.idempotencyKey || `cmp_${run.id}`,
        }
      );

      await comparisonService.attachJobId(run.id, req.user.workspaceId, job.id);

      return res.status(202).json({
        success: true,
        runId: run.id,
        jobId: job.id,
        status: 'queued',
        data: {
          runId: run.id,
          jobId: job.id,
          status: 'queued',
          mode: run.mode,
          comparison: {
            id: run.id,
            workspaceId: req.user.workspaceId,
            mode: run.mode,
            status: 'queued',
          },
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
        await quotaEngine.releaseQuota(req.user.id, 'comparisons', 1).catch(() => {});
      }
      if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({
          error: {
            code: err.code || 'COMPARISON_ERROR',
            message: err.message,
            requestId: req.id,
          },
        });
      }
      next(err);
    }
  });

  // GET /api/v1/comparisons - List workspace comparison runs (newest first, paginated)
  router.get('/', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
      const { runs, total } = await comparisonService.listRuns(req.user.workspaceId, { limit, offset });

      res.json({
        success: true,
        data: {
          runs,
          total,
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

  // GET /api/v1/comparisons/:id - Full run summary, signal breakdowns & job status
  router.get('/:id', async (req, res, next) => {
    try {
      const run = await comparisonService.getRun(req.params.id, req.user.workspaceId);
      if (!run) {
        return res.status(404).json({
          error: {
            code: 'COMPARISON_NOT_FOUND',
            message: `Comparison run ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      let jobStatus = null;
      if (run.jobId) {
        const job = await jobQueue.getJob(run.jobId);
        if (job && job.workspaceId === req.user.workspaceId) {
          jobStatus = {
            id: job.id,
            status: job.status,
            stage: job.currentStage || job.status,
            errorCode: job.errorCode || null,
            errorMessage: job.errorMessage || null,
            attemptCount: job.attemptCount,
            updatedAt: job.updatedAt,
          };
        }
      }

      res.json({
        success: true,
        data: {
          run,
          job: jobStatus,
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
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

  // GET /api/v1/comparisons/:id/matches - Paginated evidence filterable by matchType
  router.get('/:id/matches', async (req, res, next) => {
    try {
      const matchType = req.query.matchType ? String(req.query.matchType).trim() : undefined;
      if (matchType && !VALID_MATCH_TYPES.has(matchType)) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: `Invalid matchType "${matchType}". Allowed: exact, near_exact, semantic, modified.`,
            requestId: req.id,
          },
        });
      }

      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
      const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

      const { matches, total } = await comparisonService.getRunMatches(req.params.id, req.user.workspaceId, {
        matchType,
        limit,
        offset,
      });

      res.json({
        success: true,
        data: {
          runId: req.params.id,
          matches,
          total,
          limit,
          offset,
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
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

  // GET /api/v1/comparisons/:id/export?format=json|md
  router.get('/:id/export', async (req, res, next) => {
    try {
      const format = String(req.query.format || 'json').toLowerCase();
      if (format !== 'json' && format !== 'md' && format !== 'markdown') {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Export format must be "json" or "md".',
            requestId: req.id,
          },
        });
      }

      const exported = await comparisonService.exportRunReport(req.params.id, req.user.workspaceId, format);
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

module.exports = { createComparisonsRouter };
