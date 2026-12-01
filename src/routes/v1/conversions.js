/**
 * DocxCheck - V1 Deterministic File Converter Route Handler
 * Supports single and batch conversions with daily quota limits,
 * layout approximation warnings, and authorized signed artifact downloads.
 */

const express = require('express');
const { converterService, SUPPORTED_CONVERSIONS } = require('../../services/converterService');
const { documentService } = require('../../services/documentService');
const { quotaEngine } = require('../../services/quotaEngine');
const { jobQueue } = require('../../services/jobQueue');

function createConversionsRouter(authMiddleware) {
  const router = express.Router();

  /**
   * POST /api/v1/conversions
   * Submits a single or batch conversion request.
   */
  router.post('/', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

      // Normalize single vs batch payload
      const items = Array.isArray(req.body.conversions)
        ? req.body.conversions
        : [req.body];

      if (items.length === 0 || !items[0]?.sourceDocumentId || !items[0]?.targetFormat) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'sourceDocumentId and targetFormat are required.',
            requestId: req.id,
          },
        });
      }

      // 1. Enforce atomic daily conversions quota for the requested batch size
      await quotaEngine.enforceQuota(req.user.id, tier, 'conversions', items.length);

      const createdConversions = [];
      const queuedJobs = [];

      for (const item of items) {
        const { sourceDocumentId, sourceVersionId, targetFormat, options = {} } = item;

        // Verify document ownership
        const doc = await documentService.getDocument(sourceDocumentId, workspaceId);
        if (!doc) {
          return res.status(404).json({
            error: {
              code: 'DOCUMENT_NOT_FOUND',
              message: `Document ${sourceDocumentId} not found in your workspace.`,
              requestId: req.id,
            },
          });
        }

        const activeVersion = doc.currentVersion || {};
        const versionId = sourceVersionId || doc.currentVersionId || activeVersion.id || doc.id;
        const sourceFormat = (doc.fileType || 'txt').toLowerCase().replace('.', '');
        const targetFmt = (targetFormat || '').toLowerCase().replace('.', '');

        // Validate format pair
        if (!converterService.isSupportedPair(sourceFormat, targetFmt)) {
          return res.status(400).json({
            error: {
              code: 'UNSUPPORTED_CONVERSION_PAIR',
              message: `Conversion from ${sourceFormat.toUpperCase()} to ${targetFmt.toUpperCase()} is not supported. Supported pairs: ${Array.from(SUPPORTED_CONVERSIONS).join(', ')}`,
              requestId: req.id,
            },
          });
        }

        // Create conversion job record
        const convJob = await converterService.createConversionJob(workspaceId, {
          sourceDocumentId: doc.id,
          sourceVersionId: versionId,
          sourceFormat,
          targetFormat: targetFmt,
          options,
        });

        // Enqueue background worker job
        const { job } = await jobQueue.enqueue(
          workspaceId,
          'file_convert',
          {
            conversionJobId: convJob.id,
            workspaceId,
            storagePath: activeVersion.storagePath,
            filename: doc.title,
            sourceFormat,
            targetFormat: targetFmt,
            options,
          },
          {
            idempotencyKey: `convert_${convJob.id}`,
          }
        );

        createdConversions.push(convJob);
        queuedJobs.push(job);
      }

      const isSingle = !Array.isArray(req.body.conversions);

      res.status(202).json({
        success: true,
        data: isSingle
          ? {
              conversion: createdConversions[0],
              job: queuedJobs[0],
            }
          : {
              conversions: createdConversions,
              jobs: queuedJobs,
              count: createdConversions.length,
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
   * GET /api/v1/conversions
   * Lists conversion jobs for the authenticated workspace.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const limit = parseInt(req.query.limit, 10) || 20;
      const offset = parseInt(req.query.offset, 10) || 0;
      const conversions = await converterService.listConversionJobs(req.user.workspaceId, { limit, offset });

      res.json({
        success: true,
        data: {
          conversions,
          count: conversions.length,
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
   * GET /api/v1/conversions/:id
   * Queries conversion status, warnings, and output metadata.
   */
  router.get('/:id', authMiddleware, async (req, res, next) => {
    try {
      const conversion = await converterService.getConversionJob(req.params.id, req.user.workspaceId);
      if (!conversion) {
        return res.status(404).json({
          error: {
            code: 'CONVERSION_NOT_FOUND',
            message: `Conversion job ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: { conversion },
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
   * GET /api/v1/conversions/:id/download
   * Streams the converted file or issues an authorized download.
   */
  router.get('/:id/download', authMiddleware, async (req, res, next) => {
    try {
      const fileData = await converterService.getDownloadStreamOrBuffer(req.params.id, req.user.workspaceId);

      res.setHeader('Content-Type', fileData.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${fileData.filename}"`);
      res.send(fileData.buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createConversionsRouter };
