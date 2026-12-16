/**
 * DocxCheck - Development & Test Lab Support Router
 * Provides system diagnostics and fixture inspection.
 * Strictly forbidden in production (server-enforced).
 */

const express = require('express');
const { isLiveDbEnabled } = require('../../db/pool');
const { jobQueue } = require('../../services/jobQueue');
const { storageService } = require('../../services/storageService');
const { getNeonDiagnostics, signRealtimeChannelToken } = require('../../services/neonServices');

function createDevRouter() {
  const router = express.Router();

  // Enforce development-only gate: reject immediately in production
  router.use((req, res, next) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Development routes are disabled in production.',
          requestId: req.id,
        },
      });
    }
    next();
  });

  /**
   * GET /api/v1/dev/system-health
   * Deep diagnostics for Backend Lab Panel A
   */
  router.get('/system-health', async (req, res) => {
    const isPgConnected = isLiveDbEnabled();

    const queuedJobs = Array.from(jobQueue.jobs.values()).filter((j) => j.status === 'queued').length;
    const leasedJobs = Array.from(jobQueue.jobs.values()).filter((j) => j.status === 'leased').length;
    const storageObjectCount = storageService.storageObjects.size;

    res.json({
      success: true,
      data: {
        api: {
          status: 'online',
          environment: process.env.NODE_ENV || 'development',
          uptimeSeconds: Math.floor(process.uptime()),
          nodeVersion: process.version,
        },
        database: {
          postgresql: isPgConnected ? 'connected' : 'in-memory-fallback',
        },
        storage: {
          provider: 'private-quarantine-store',
          activeObjects: storageObjectCount,
          buckets: ['quarantine-private', 'documents-private', 'artifacts-private'],
        },
        worker: {
          status: 'ready',
          queuedJobsCount: queuedJobs,
          activeLeasedJobsCount: leasedJobs,
        },
      },
      meta: {
        requestId: req.id,
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * POST /api/v1/dev/trigger-worker
   * Executes one background worker loop cycle immediately on demand in dev.
   */
  router.post('/trigger-worker', async (req, res, next) => {
    try {
      const { BackgroundWorker } = require('../../../worker/index');
      const devWorker = new BackgroundWorker('dev_manual_worker');
      const job = await jobQueue.claimNextJob(devWorker.workerId, 60);

      if (job) {
        await devWorker.executeJobWithHeartbeat(job);
        res.json({
          success: true,
          data: { message: `Worker executed job ${job.id}`, jobId: job.id, status: 'succeeded' },
          meta: { requestId: req.id },
        });
      } else {
        res.json({
          success: true,
          data: { message: 'No pending jobs in queue.' },
          meta: { requestId: req.id },
        });
      }
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/dev/neon-status
   * Returns sanitized configuration diagnostics for all 5 Neon primitives.
   */
  router.get('/neon-status', async (req, res) => {
    res.json({
      success: true,
      data: getNeonDiagnostics(),
      meta: {
        requestId: req.id,
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * POST /api/v1/dev/neon-realtime-token
   * Mints a short-lived HMAC-signed Neon Realtime channel token.
   */
  router.post('/neon-realtime-token', async (req, res) => {
    const channel = (req.body && req.body.channel) || 'workspace:default';
    const tokenInfo = signRealtimeChannelToken(channel, 300);
    if (!tokenInfo) {
      return res.status(503).json({
        success: false,
        error: { code: 'REALTIME_UNCONFIGURED', message: 'Neon Realtime is not configured.' },
      });
    }
    return res.json({
      success: true,
      data: tokenInfo,
      meta: {
        requestId: req.id,
        timestamp: new Date().toISOString(),
      },
    });
  });

  return router;
}

module.exports = { createDevRouter };
