/**
 * DocxCheck - V1 Spreadsheet Intelligence Route Handler
 * Manages asynchronous spreadsheet analysis, statistical metrics,
 * anomaly inspection, chart-ready specs, and sanitized CSV/XLSX/JSON exports.
 */

const express = require('express');
const { excelService } = require('../../services/excelService');
const { documentService } = require('../../services/documentService');
const { quotaEngine } = require('../../services/quotaEngine');
const { jobQueue } = require('../../services/jobQueue');

function createSpreadsheetsRouter(authMiddleware) {
  const router = express.Router();

  /**
   * POST /api/v1/spreadsheet-analyses
   * Enqueues a deterministic spreadsheet analysis job.
   */
  router.post('/', authMiddleware, async (req, res, next) => {
    let quotaReserved = false;
    try {
      const { documentId, versionId, analysisType = 'full_workbook' } = req.body || {};

      if (!documentId) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'documentId is required.',
            requestId: req.id,
          },
        });
      }

      const workspaceId = req.user.workspaceId;
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

      // 1. Verify document ownership in caller's workspace
      const doc = await documentService.getDocument(documentId, workspaceId);
      if (!doc) {
        return res.status(404).json({
          error: {
            code: 'DOCUMENT_NOT_FOUND',
            message: 'Spreadsheet document not found in your workspace.',
            requestId: req.id,
          },
        });
      }

      const activeVersion = doc.currentVersion || {};
      const targetVersionId = versionId || doc.currentVersionId || activeVersion.id || doc.id;
      const storagePath = activeVersion.storagePath;

      // 2. Enforce atomic daily quota
      await quotaEngine.enforceQuota(req.user.id, tier, 'excel_analyses', 1);
      quotaReserved = true;

      // 3. Create analysis entity
      const analysis = await excelService.createSpreadsheetAnalysis(workspaceId, {
        documentId: doc.id,
        versionId: targetVersionId,
        analysisType,
      });

      // 4. Enqueue background analysis job
      const { job } = await jobQueue.enqueue(
        workspaceId,
        'spreadsheet_analyze',
        {
          analysisId: analysis.id,
          documentId: doc.id,
          versionId: targetVersionId,
          storagePath,
          filename: doc.title,
          workspaceId,
        },
        {
          idempotencyKey: `excel_${analysis.id}`,
        }
      );

      res.status(202).json({
        success: true,
        data: {
          analysis: {
            id: analysis.id,
            documentId: doc.id,
            status: 'queued',
            analysisType,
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
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      if (quotaReserved) {
        await quotaEngine.releaseQuota(req.user.id, 'excel_analyses', 1).catch(() => {});
      }
      next(err);
    }
  });

  /**
   * GET /api/v1/spreadsheet-analyses
   * Lists analyses for the authorized workspace.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const limit = parseInt(req.query.limit, 10) || 20;
      const offset = parseInt(req.query.offset, 10) || 0;
      const analyses = await excelService.listSpreadsheetAnalyses(req.user.workspaceId, { limit, offset });

      res.json({
        success: true,
        data: {
          analyses,
          count: analyses.length,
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
   * GET /api/v1/spreadsheet-analyses/:id
   * Retrieves full analysis results, stats, sheet previews, anomalies, and chart specs.
   */
  router.get('/:id', authMiddleware, async (req, res, next) => {
    try {
      const analysis = await excelService.getSpreadsheetAnalysis(req.params.id, req.user.workspaceId);
      if (!analysis) {
        return res.status(404).json({
          error: {
            code: 'ANALYSIS_NOT_FOUND',
            message: `Spreadsheet analysis ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: { analysis },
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
   * GET /api/v1/spreadsheet-analyses/:id/export
   * Exports sanitized analysis in JSON, CSV, or XLSX format.
   */
  router.get('/:id/export', authMiddleware, async (req, res, next) => {
    try {
      const format = req.query.format || 'json';
      const exported = await excelService.exportAnalysis(req.params.id, req.user.workspaceId, format);

      const buf = Buffer.isBuffer(exported.data) ? exported.data : Buffer.from(String(exported.data || ''), 'utf8');
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createSpreadsheetsRouter };
