/**
 * DocxCheck - V1 Evidence Reports & Exports Route Handler
 * Compiles structured forensic evidence dossiers from authorized workspace runs,
 * and provides multi-format exports in PDF, DOCX, XLSX, CSV, JSON, HTML, and TXT.
 */

const express = require('express');
const { reportService } = require('../../services/reportService');
const { quotaEngine } = require('../../services/quotaEngine');

function createReportsRouter(authMiddleware) {
  const router = express.Router();

  /**
   * POST /api/v1/reports
   * Compiles a structured evidence report from workspace runs.
   */
  router.post('/', authMiddleware, async (req, res, next) => {
    let quotaReserved = false;
    try {
      const {
        title,
        reportType = 'comparison',
        sourceDocumentIds = [],
        sourceRunIds = [],
        reviewNotes = '',
      } = req.body || {};

      const workspaceId = req.user.workspaceId;
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

      // 1. Enforce atomic daily reports quota
      await quotaEngine.enforceQuota(req.user.id, tier, 'evidence_reports', 1);
      quotaReserved = true;

      // 2. Compile report
      const report = await reportService.compileReport(workspaceId, {
        title,
        reportType,
        sourceDocumentIds,
        sourceRunIds,
        reviewNotes,
      });

      res.status(201).json({
        success: true,
        data: { report },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      if (quotaReserved) {
        await quotaEngine.releaseQuota(req.user.id, 'evidence_reports', 1).catch(() => {});
      }
      next(err);
    }
  });

  /**
   * GET /api/v1/reports
   * Lists workspace evidence reports.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const reportType = req.query.reportType || null;
      const limit = parseInt(req.query.limit, 10) || 20;
      const offset = parseInt(req.query.offset, 10) || 0;

      const reports = await reportService.listReports(req.user.workspaceId, { reportType, limit, offset });

      res.json({
        success: true,
        data: {
          reports,
          count: reports.length,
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
   * GET /api/v1/reports/:id
   * Retrieves full structured report JSON.
   */
  router.get('/:id', authMiddleware, async (req, res, next) => {
    try {
      const report = await reportService.getReport(req.params.id, req.user.workspaceId);
      if (!report) {
        return res.status(404).json({
          error: {
            code: 'REPORT_NOT_FOUND',
            message: `Evidence report ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: { report },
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
   * GET /api/v1/reports/:id/export
   * Generates authorized file export in PDF, DOCX, XLSX, CSV, JSON, HTML, or TXT.
   */
  router.get('/:id/export', authMiddleware, async (req, res, next) => {
    try {
      const format = req.query.format || 'pdf';
      const fileData = await reportService.exportReportBuffer(req.params.id, req.user.workspaceId, format);

      const buf = Buffer.isBuffer(fileData.buffer) ? fileData.buffer : Buffer.from(String(fileData.buffer || ''), 'utf8');
      res.setHeader('Content-Type', fileData.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${fileData.filename}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createReportsRouter };
