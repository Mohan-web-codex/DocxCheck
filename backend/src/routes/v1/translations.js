/**
 * DocxCheck - V1 Translations API Routes (/api/v1/translations)
 * Structure-preserving document translation with workspace isolation,
 * atomic daily quota enforcement, Turnstile/burst protection, human-in-the-loop
 * segment editing, and safe multi-format exports.
 */

const express = require('express');
const { translationService } = require('../../services/translationService');
const { jobQueue } = require('../../services/jobQueue');
const { quotaEngine } = require('../../services/quotaEngine');
const { antiAbuseService } = require('../../services/antiAbuse');

function createTranslationsRouter(authMiddleware) {
  const router = express.Router();
  router.use(authMiddleware);

  // GET /api/v1/translations/languages - Priority language catalog (Indian languages first)
  router.get('/languages', (req, res) => {
    res.json({
      success: true,
      data: {
        languages: translationService.getSupportedLanguages(),
      },
      meta: { requestId: req.id },
    });
  });

  // POST /api/v1/translations - Create & enqueue translation job
  router.post('/', async (req, res, next) => {
    let quotaReserved = false;
    const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

    try {
      const body = req.body || {};
      const { documentId, sourceLanguage = 'auto', targetLanguage, scope = 'full', scopeSpec = {}, glossary = {}, turnstileToken, idempotencyKey } = body;

      // 1. Validate inputs BEFORE consuming quota
      translationService.validateTranslationRequest({ documentId, targetLanguage, scope, glossary });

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
        const token = turnstileToken || req.header('x-turnstile-token');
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

      // 3. Verify document ownership (fail closed) BEFORE quota reservation
      const translationJob = await translationService.createTranslationJob(req.user.workspaceId, {
        documentId,
        sourceLanguage,
        targetLanguage,
        scope,
        scopeSpec,
        glossary,
      });

      // 4. Atomic quota reservation (1/day guest, 20/day registered)
      let quotaResult;
      try {
        quotaResult = await quotaEngine.enforceQuota(req.user.id, tier, 'translations', 1);
        quotaReserved = true;
      } catch (quotaErr) {
        translationService.jobs.delete(translationJob.id);
        return res.status(429).json({
          error: {
            code: 'QUOTA_EXCEEDED',
            resource: 'translations',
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

      // 5. Enqueue background worker job
      const { job } = await jobQueue.enqueue(
        req.user.workspaceId,
        'document_translate',
        {
          translationId: translationJob.id,
          workspaceId: req.user.workspaceId,
          documentId: translationJob.documentId,
          targetLanguage: translationJob.targetLanguage,
        },
        {
          userId: req.user.id,
          idempotencyKey: idempotencyKey || `tr_${translationJob.id}`,
        }
      );

      await translationService.attachJobId(translationJob.id, req.user.workspaceId, job.id);

      return res.status(202).json({
        success: true,
        translationId: translationJob.id,
        jobId: job.id,
        status: 'queued',
        data: {
          translationId: translationJob.id,
          jobId: job.id,
          status: 'queued',
          translation: translationJob,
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
        await quotaEngine.releaseQuota(req.user.id, 'translations', 1).catch(() => {});
      }
      if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({
          error: {
            code: err.code || 'TRANSLATION_ERROR',
            message: err.message,
            requestId: req.id,
          },
        });
      }
      next(err);
    }
  });

  // GET /api/v1/translations - List workspace translation jobs (paginated, newest first)
  router.get('/', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
      const result = await translationService.listTranslationJobs(req.user.workspaceId, { limit, offset });

      res.json({
        success: true,
        data: {
          translations: result.translations,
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

  // GET /api/v1/translations/:id - Return job metadata, progress, quality summary, and aligned segments
  router.get('/:id', async (req, res, next) => {
    try {
      const translation = await translationService.getTranslationJob(req.params.id, req.user.workspaceId);
      if (!translation) {
        return res.status(404).json({
          error: {
            code: 'TRANSLATION_NOT_FOUND',
            message: `Translation job ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      let jobStatus = null;
      if (translation.jobId) {
        const job = await jobQueue.getJob(translation.jobId);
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
          translation,
          segments: translation.segments || [],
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

  // PATCH /api/v1/translations/:id/segments/:segmentId - Human-in-the-loop segment edit & review
  router.patch('/:id/segments/:segmentId', async (req, res, next) => {
    try {
      const { translatedText, editedText, reviewed } = req.body || {};
      const resolvedText = translatedText !== undefined ? translatedText : editedText;
      const updated = await translationService.updateSegment(
        req.params.id,
        req.params.segmentId,
        req.user.workspaceId,
        { translatedText: resolvedText, reviewed }
      );

      if (!updated) {
        return res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'Translation job or segment not found.',
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: { segment: updated },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      if (err.statusCode === 400 || err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({
          error: { code: err.code, message: err.message, requestId: req.id },
        });
      }
      next(err);
    }
  });

  // GET /api/v1/translations/:id/export?format=md|json|txt|bilingual-html
  router.get('/:id/export', async (req, res, next) => {
    try {
      const format = String(req.query.format || 'md').toLowerCase();
      if (!['md', 'markdown', 'json', 'txt', 'bilingual-html', 'html'].includes(format)) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Supported export formats: md, json, txt, bilingual-html.',
            requestId: req.id,
          },
        });
      }

      const exported = await translationService.exportTranslation(req.params.id, req.user.workspaceId, format);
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

module.exports = { createTranslationsRouter };
