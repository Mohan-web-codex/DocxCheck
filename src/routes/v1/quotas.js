/**
 * DocxCheck - V1 Quota Engine Route Handler
 * Returns active tier policy limits, usage counters, and remaining quotas.
 */

const express = require('express');
const { quotaEngine } = require('../../services/quotaEngine');

function createQuotaRouter(authMiddleware) {
  const router = express.Router();

  /**
   * GET /api/v1/quotas
   * Retrieves current tier policies, usage counters, and rolling window limits.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');
      const policy = quotaEngine.getPolicyForTier(tier);

      const today = new Date().toISOString().slice(0, 10);
      const uploadsUsed = quotaEngine.memoryCounters.get(`${req.user.id}:uploads:${today}`) || 0;
      const pagesUsed = quotaEngine.memoryCounters.get(`${req.user.id}:pages:${today}`) || 0;
      const chatsUsed = quotaEngine.memoryCounters.get(`${req.user.id}:chats:${today}`) || 0;
      const comparisonsUsed = quotaEngine.memoryCounters.get(`${req.user.id}:comparisons:${today}`) || 0;

      const resetAt = new Date();
      resetAt.setUTCHours(24, 0, 0, 0);

      res.json({
        success: true,
        data: {
          tier,
          isAnonymous: req.user.isAnonymous,
          policy: {
            maxUploadsPerDay: policy.dailyUploadsLimit,
            maxBytesPerFile: policy.maxFileSizeBytes,
            maxPagesPerDoc: policy.maxPagesPerDoc,
            maxPagesPerDay: policy.dailyPagesLimit,
            maxConcurrentJobs: policy.maxConcurrentJobs,
            maxChatMessagesPerDay: policy.dailyChatLimit,
            maxComparisonsPerDay: policy.dailyComparisonLimit,
            maxDocsPerComparison: tier === 'guest' ? 2 : 100,
            retentionHours: policy.retentionHours,
          },
          usage: {
            uploadsToday: uploadsUsed,
            pagesToday: pagesUsed,
            chatsToday: chatsUsed,
            comparisonsToday: comparisonsUsed,
            activeJobs: 0,
          },
          remaining: {
            uploads: Math.max(0, policy.dailyUploadsLimit - uploadsUsed),
            pages: Math.max(0, policy.dailyPagesLimit - pagesUsed),
            chats: Math.max(0, policy.dailyChatLimit - chatsUsed),
            comparisons: Math.max(0, policy.dailyComparisonLimit - comparisonsUsed),
          },
          resetsAt: resetAt.toISOString(),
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

  return router;
}

module.exports = { createQuotaRouter };
