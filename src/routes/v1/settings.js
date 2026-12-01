/**
 * DocxCheck - V1 Workspace Settings & Privacy Controls Route Handler
 */

const express = require('express');
const { settingsService } = require('../../services/settingsService');
const { quotaEngine } = require('../../services/quotaEngine');

function createSettingsRouter(authMiddleware) {
  const router = express.Router();

  /**
   * GET /api/v1/settings
   * Fetches caller workspace preferences + live quota snapshot.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

      const [settings, quota] = await Promise.all([
        settingsService.getSettings(workspaceId),
        quotaEngine.getUsageSnapshot(req.user.id, tier),
      ]);

      res.json({
        success: true,
        data: {
          settings,
          quota,
        },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/v1/settings
   * Updates language, Auto-OCR, privacy mode, and reduced-motion preferences.
   */
  router.patch('/', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const settings = await settingsService.updateSettings(workspaceId, req.body || {});

      res.json({
        success: true,
        data: { settings },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/settings/export-data
   * Exports caller's workspace metadata & derived runs as JSON.
   */
  router.post('/export-data', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const exportData = await settingsService.exportWorkspaceData(workspaceId);

      res.json({
        success: true,
        data: exportData,
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/v1/settings/guest-data
   * Deletes all caller-owned guest documents, chunks, runs, and storage objects cleanly.
   */
  router.delete('/guest-data', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const result = await settingsService.purgeGuestWorkspaceData(workspaceId);

      res.json({
        success: true,
        data: result,
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createSettingsRouter };
