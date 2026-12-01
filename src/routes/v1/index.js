/**
 * DocxCheck - V1 API Route Aggregator
 * Mounts all version 1 domain routers under /api/v1.
 */

const express = require('express');
const { createAuthRouter } = require('./auth');
const { createQuotaRouter } = require('./quotas');
const { createDocumentsRouter } = require('./documents');
const { createJobsRouter } = require('./jobs');
const { createDevRouter } = require('./dev');
const { createChatRouter } = require('./chat');
const { createAskDocToolsRouter } = require('./askDocTools');
const { createComparisonsRouter } = require('./comparisons');
const { createTranslationsRouter } = require('./translations');
const { createSummariesRouter } = require('./summaries');
const { createSpreadsheetsRouter } = require('./spreadsheets');
const { createConversionsRouter } = require('./conversions');
const { createReportsRouter } = require('./reports');
const { createEditorRouter } = require('./editor');
const { createSettingsRouter } = require('./settings');

function createV1Router(authMiddleware, jwtSecret) {
  const router = express.Router();

  router.use('/auth', createAuthRouter(jwtSecret));
  router.use('/quotas', createQuotaRouter(authMiddleware));
  router.use('/documents', createDocumentsRouter(authMiddleware));
  router.use('/jobs', createJobsRouter(authMiddleware));
  router.use('/chat', createChatRouter(authMiddleware));
  router.use('/ask-doc', createAskDocToolsRouter(authMiddleware));
  router.use('/comparisons', createComparisonsRouter(authMiddleware));
  router.use('/translations', createTranslationsRouter(authMiddleware));
  router.use('/summaries', createSummariesRouter(authMiddleware));
  router.use('/spreadsheet-analyses', createSpreadsheetsRouter(authMiddleware));
  router.use('/conversions', createConversionsRouter(authMiddleware));
  router.use('/reports', createReportsRouter(authMiddleware));
  router.use('/exports', createReportsRouter(authMiddleware));
  router.use('/editor', createEditorRouter(authMiddleware));
  router.use('/settings', createSettingsRouter(authMiddleware));
  router.use('/dev', createDevRouter());

  // V1 Fallback 404 handler
  router.use((req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `API route not found: ${req.method} ${req.originalUrl}`,
        requestId: req.id,
      },
    });
  });

  return router;
}

module.exports = { createV1Router };
