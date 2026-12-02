/**
 * DocxCheck - Ask Doc Tools API Routes (/api/v1/ask-doc)
 * Source Provenance tracing and Point-by-Point AI Signal detection endpoints
 * with strict fail-closed ownership, atomic quotas, Turnstile/burst protection.
 */

const express = require('express');
const { askDocService } = require('../../services/askDocService');
const { quotaEngine } = require('../../services/quotaEngine');
const { antiAbuseService } = require('../../services/antiAbuse');

function createAskDocToolsRouter(authMiddleware) {
  const router = express.Router();
  router.use(authMiddleware);

  async function enforceAntiAbuse(req, res) {
    const clientIp = antiAbuseService.extractClientIp(req);
    let risk;
    try {
      risk = antiAbuseService.inspectNetworkRisk(clientIp);
    } catch (burstErr) {
      res.status(429).json({
        error: {
          code: burstErr.code || 'NETWORK_BURST_EXCEEDED',
          message: burstErr.message,
          requestId: req.id,
        },
      });
      return false;
    }

    if (risk.requiresTurnstile) {
      const token = req.body?.turnstileToken || req.header('x-turnstile-token');
      if (!token) {
        res.status(403).json({
          error: {
            code: 'BOT_CHALLENGE_REQUIRED',
            message: 'Suspicious network burst detected. Turnstile verification required.',
            requestId: req.id,
          },
        });
        return false;
      }
      const verified = await antiAbuseService.verifyTurnstileToken(token, clientIp);
      if (!verified.success) {
        res.status(403).json({
          error: {
            code: 'BOT_CHALLENGE_FAILED',
            message: verified.error || 'Turnstile verification failed.',
            requestId: req.id,
          },
        });
        return false;
      }
    }
    return true;
  }

  // POST /api/v1/ask-doc/source-trace
  router.post('/source-trace', async (req, res, next) => {
    let quotaReserved = false;
    try {
      const { documentId, includeExternal } = req.body || {};

      if (!documentId || typeof documentId !== 'string') {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'documentId is required.', requestId: req.id },
        });
      }

      if (!(await enforceAntiAbuse(req, res))) return;

      // Fail-closed ownership check BEFORE quota reservation
      await askDocService._verifyDocumentOwnership([documentId], req.user.workspaceId);

      // Enforce source_trace_runs quota (2/day guest, 25/day registered)
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');
      let quotaResult;
      try {
        quotaResult = await quotaEngine.enforceQuota(req.user.id, tier, 'source_trace_runs', 1);
        quotaReserved = true;
      } catch (quotaErr) {
        return res.status(429).json({
          error: {
            code: 'QUOTA_EXCEEDED',
            resource: 'source_trace_runs',
            limit: quotaErr.limit,
            used: quotaErr.current,
            resetAt: quotaErr.resetAt,
            upgradePrompt: Boolean(quotaErr.upgradeRequired),
            message: quotaErr.message,
            requestId: req.id,
          },
        });
      }

      const result = await askDocService.runSourceTrace(documentId, req.user.workspaceId, {
        includeExternal: Boolean(includeExternal),
      });

      res.json({
        runId: result.id,
        runType: 'source_trace',
        status: result.status,
        result: result.result,
        quotaRemaining: quotaResult?.remaining,
        requestId: req.id,
      });
    } catch (err) {
      if (quotaReserved && (err.statusCode === 502 || err.statusCode === 503 || err.code === 'AI_ALL_PROVIDERS_FAILED' || err.code === 'AI_NO_PROVIDERS')) {
        await quotaEngine.releaseQuota(req.user.id, 'source_trace_runs', 1).catch(() => {});
      }
      if (err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  // POST /api/v1/ask-doc/ai-signals
  router.post('/ai-signals', async (req, res, next) => {
    let quotaReserved = false;
    try {
      const { documentId } = req.body || {};

      if (!documentId || typeof documentId !== 'string') {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'documentId is required.', requestId: req.id },
        });
      }

      if (!(await enforceAntiAbuse(req, res))) return;

      // Fail-closed ownership check BEFORE quota reservation
      await askDocService._verifyDocumentOwnership([documentId], req.user.workspaceId);

      // Enforce ai_signal_scans quota (2/day guest, 25/day registered)
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');
      let quotaResult;
      try {
        quotaResult = await quotaEngine.enforceQuota(req.user.id, tier, 'ai_signal_scans', 1);
        quotaReserved = true;
      } catch (quotaErr) {
        return res.status(429).json({
          error: {
            code: 'QUOTA_EXCEEDED',
            resource: 'ai_signal_scans',
            limit: quotaErr.limit,
            used: quotaErr.current,
            resetAt: quotaErr.resetAt,
            upgradePrompt: Boolean(quotaErr.upgradeRequired),
            message: quotaErr.message,
            requestId: req.id,
          },
        });
      }

      const result = await askDocService.runAiSignals(documentId, req.user.workspaceId);

      res.json({
        runId: result.id,
        runType: 'ai_signals',
        status: result.status,
        result: result.result,
        quotaRemaining: quotaResult?.remaining,
        requestId: req.id,
      });
    } catch (err) {
      if (quotaReserved && (err.statusCode === 502 || err.statusCode === 503 || err.code === 'AI_ALL_PROVIDERS_FAILED' || err.code === 'AI_NO_PROVIDERS')) {
        await quotaEngine.releaseQuota(req.user.id, 'ai_signal_scans', 1).catch(() => {});
      }
      if (err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  return router;
}

module.exports = { createAskDocToolsRouter };
