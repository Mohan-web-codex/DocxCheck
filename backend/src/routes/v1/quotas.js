/**
 * DocxCheck - V1 Quota Engine Route Handler
 * Returns active tier policy limits, usage counters, and remaining quotas
 * including Ask Doc chat messages, source traces, and AI signal scans.
 */

const express = require('express');
const { quotaEngine } = require('../../services/quotaEngine');

function createQuotaRouter(authMiddleware) {
  const router = express.Router();

  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');
      const { policy, counts } = await quotaEngine.getUsageSnapshot(req.user.id, tier);

      const uploadsUsed = counts.uploads || 0;
      const pagesUsed = counts.pages || 0;
      const chatsUsed = counts.ai_chat_messages || 0;
      const sourceTracesUsed = counts.source_trace_runs || 0;
      const aiSignalsUsed = counts.ai_signal_scans || 0;
      const comparisonsUsed = counts.comparisons || 0;
      const translationsUsed = counts.translations || 0;
      const summariesUsed = counts.summaries || 0;
      const conversionsUsed = counts.conversions || 0;
      const excelUsed = counts.excel_analyses || 0;
      const reportsUsed = counts.evidence_reports || 0;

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
            maxPagesPerFile: policy.maxPagesPerDoc,
            maxPagesPerDay: policy.dailyPagesLimit,
            maxConcurrentJobs: policy.maxConcurrentJobs,
            maxChatMessagesPerDay: policy.dailyChatLimit,
            maxSourceTracesPerDay: policy.dailySourceTraceLimit,
            maxAiSignalScansPerDay: policy.dailyAiSignalsLimit,
            maxComparisonsPerDay: policy.dailyComparisonLimit,
            maxDocsPerComparison: policy.maxDocsPerComparison || (tier === 'guest' ? 2 : 100),
            maxTranslationsPerDay: policy.dailyTranslationLimit,
            maxSummariesPerDay: policy.dailySummaryLimit,
            maxDocsPerSummary: policy.maxDocsPerSummary || (tier === 'guest' ? 2 : 100),
            maxConversionsPerDay: policy.dailyConversionLimit,
            dailyConversionLimit: policy.dailyConversionLimit,
            maxExcelAnalysesPerDay: policy.dailyExcelLimit || 2,
            dailyExcelLimit: policy.dailyExcelLimit || 2,
            maxReportsPerDay: policy.dailyReportLimit || 3,
            dailyReportLimit: policy.dailyReportLimit || 3,
            retentionHours: policy.retentionHours,
          },
          usage: {
            uploadsToday: uploadsUsed,
            pagesToday: pagesUsed,
            bytesToday: 0,
            chatsToday: chatsUsed,
            sourceTracesToday: sourceTracesUsed,
            aiSignalsToday: aiSignalsUsed,
            comparisonsToday: comparisonsUsed,
            translationsToday: translationsUsed,
            summariesToday: summariesUsed,
            conversionsToday: conversionsUsed,
            conversions: conversionsUsed,
            excelAnalysesToday: excelUsed,
            excelAnalyses: excelUsed,
            reportsToday: reportsUsed,
            reports: reportsUsed,
            activeJobs: 0,
          },
          remaining: {
            uploads: Math.max(0, policy.dailyUploadsLimit - uploadsUsed),
            pages: Math.max(0, policy.dailyPagesLimit - pagesUsed),
            chats: Math.max(0, policy.dailyChatLimit - chatsUsed),
            sourceTraces: Math.max(0, policy.dailySourceTraceLimit - sourceTracesUsed),
            aiSignals: Math.max(0, policy.dailyAiSignalsLimit - aiSignalsUsed),
            comparisons: Math.max(0, policy.dailyComparisonLimit - comparisonsUsed),
            translations: Math.max(0, (policy.dailyTranslationLimit || 0) - translationsUsed),
            summaries: Math.max(0, (policy.dailySummaryLimit || 0) - summariesUsed),
            conversions: Math.max(0, (policy.dailyConversionLimit || 0) - conversionsUsed),
            excelAnalyses: Math.max(0, (policy.dailyExcelLimit || 2) - excelUsed),
            reports: Math.max(0, (policy.dailyReportLimit || 3) - reportsUsed),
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
