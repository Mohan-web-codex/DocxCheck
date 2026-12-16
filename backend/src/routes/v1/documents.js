/**
 * DocxCheck - V1 Documents & Ingestion Route Handler
 * Implements two-phase private quarantine upload, metadata registration,
 * background job enqueueing, authorized downloads, and deletion with tenant isolation.
 */

const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const { quotaEngine } = require('../../services/quotaEngine');
const { storageService } = require('../../services/storageService');
const { documentService } = require('../../services/documentService');
const { ingestionService } = require('../../services/ingestionService');
const { jobQueue } = require('../../services/jobQueue');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

function createDocumentsRouter(authMiddleware) {
  const router = express.Router();

  /**
   * POST /api/v1/documents/upload (and /upload-session alias)
   * Step 1: Pre-flight check and signed quarantine upload session generation.
   */
  const handleCreateUploadSession = async (req, res, next) => {
    try {
      const { filename, declaredSizeBytes, declaredMimeType, clientSha256 } = req.body || {};

      if (!filename || !declaredSizeBytes || !clientSha256) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'filename, declaredSizeBytes, and clientSha256 are required.',
            requestId: req.id,
          },
        });
      }

      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

      // 1. Enforce file size ceiling
      await quotaEngine.enforceQuota(req.user.id, tier, 'fileSize', 1, {
        fileSizeBytes: declaredSizeBytes,
      });

      // 2. Enforce daily uploads quota
      await quotaEngine.enforceQuota(req.user.id, tier, 'uploads', 1);

      // 3. Generate pre-signed upload session target in private quarantine
      const uploadSessionId = crypto.randomUUID();
      const signedUpload = await storageService.createLiveSignedUploadUrl(
        req.user.workspaceId,
        uploadSessionId,
        filename
      );

      res.status(201).json({
        success: true,
        data: {
          uploadSessionId,
          uploadUrl: signedUpload.uploadUrl,
          storagePath: signedUpload.storagePath,
          bucket: signedUpload.bucket,
          expiresAt: signedUpload.expiresAt,
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  router.post('/upload', authMiddleware, handleCreateUploadSession);
  router.post('/upload-session', authMiddleware, handleCreateUploadSession);

  /**
   * POST /api/v1/documents/complete (and /complete-upload alias)
   * Step 2: Finalizes upload, registers document version, and queues background ingest job.
   */
  const handleCompleteUpload = async (req, res, next) => {
    try {
      const { uploadSessionId, storagePath, filename, fileSizeBytes, clientSha256, declaredMimeType } = req.body || {};

      if (!uploadSessionId || !storagePath) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'uploadSessionId and storagePath are required.',
            requestId: req.id,
          },
        });
      }

      // Determine file extension format
      const ext = (filename || '').split('.').pop()?.toLowerCase() || 'pdf';

      // 1. Create document entity
      const doc = await documentService.createDocument(req.user.workspaceId, req.user.id, {
        title: filename || 'Untitled Document',
        fileType: ext,
      });

      // 2. Create document version record
      const version = await documentService.createDocumentVersion(doc.id, req.user.workspaceId, {
        versionNumber: 1,
        sha256: clientSha256 || crypto.randomBytes(32).toString('hex'),
        storagePath,
        fileSizeBytes: fileSizeBytes || 0,
      });

      // 3. Enqueue background ingestion job in PostgreSQL queue
      const { job } = await jobQueue.enqueue(
        req.user.workspaceId,
        'document_ingest',
        {
          documentId: doc.id,
          versionId: version.id,
          storagePath,
          filename: filename || 'document.pdf',
          workspaceId: req.user.workspaceId,
          declaredMimeType: declaredMimeType || 'application/pdf',
          sha256: version.sha256,
        },
        {
          idempotencyKey: `ingest_${version.id}`,
        }
      );

      res.status(202).json({
        success: true,
        data: {
          document: {
            id: doc.id,
            title: doc.title,
            currentVersionId: version.id,
            status: 'quarantined',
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
      next(err);
    }
  };

  router.post('/complete', authMiddleware, handleCompleteUpload);
  router.post('/complete-upload', authMiddleware, handleCompleteUpload);

  /**
   * POST /api/v1/documents/upload-direct
   * Development / Test lab helper: Direct multipart upload bypassing signed URL simulation.
   */
  router.post('/upload-direct', authMiddleware, upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'No file uploaded.',
            requestId: req.id,
          },
        });
      }

      const file = req.file;
      const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

      // 1. Quota checks
      await quotaEngine.enforceQuota(req.user.id, tier, 'fileSize', 1, {
        fileSizeBytes: file.size,
      });
      await quotaEngine.enforceQuota(req.user.id, tier, 'uploads', 1);

      // 2. Validate magic bytes + extension
      const magic = ingestionService.verifyMagicBytes(file.buffer, file.mimetype, file.originalname);
      if (!magic.isValid) {
        return res.status(415).json({
          error: {
            code: 'UNSUPPORTED_MEDIA_TYPE',
            message: magic.error,
            requestId: req.id,
          },
        });
      }

      const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const uploadSessionId = crypto.randomUUID();
      const storagePath = `quarantine/${req.user.workspaceId}/${uploadSessionId}/${file.originalname}`;

      // Store in quarantine private bucket
      await storageService.putObject('quarantine-private', storagePath, file.buffer, {
        mimeType: magic.mimeType,
        originalName: file.originalname,
      });

      // Create document and version records
      const doc = await documentService.createDocument(req.user.workspaceId, req.user.id, {
        title: file.originalname,
        fileType: magic.detectedFormat,
      });

      const version = await documentService.createDocumentVersion(doc.id, req.user.workspaceId, {
        versionNumber: 1,
        sha256,
        storagePath,
        fileSizeBytes: file.size,
      });

      // Enqueue ingestion job
      const { job } = await jobQueue.enqueue(
        req.user.workspaceId,
        'document_ingest',
        {
          documentId: doc.id,
          versionId: version.id,
          storagePath,
          filename: file.originalname,
          workspaceId: req.user.workspaceId,
          declaredMimeType: magic.mimeType,
          sha256,
        },
        {
          idempotencyKey: `ingest_${version.id}`,
        }
      );

      res.status(202).json({
        success: true,
        data: {
          document: {
            id: doc.id,
            title: doc.title,
            currentVersionId: version.id,
            status: 'quarantined',
          },
          job: {
            id: job.id,
            jobType: job.jobType,
            status: job.status,
            stage: 'queued',
          },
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
   * GET /api/v1/documents/:id
   * Retrieves document metadata and extracted text, enforcing workspace isolation.
   */
  router.get('/:id', authMiddleware, async (req, res, next) => {
    try {
      const doc = await documentService.getDocument(req.params.id, req.user.workspaceId);

      if (!doc) {
        return res.status(404).json({
          error: {
            code: 'DOCUMENT_NOT_FOUND',
            message: `Document ${req.params.id} was not found.`,
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: { document: doc },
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
   * GET /api/v1/documents/:id/download
   * Generates a signed download URL for an authorized document.
   */
  router.get('/:id/download', authMiddleware, async (req, res, next) => {
    try {
      const doc = await documentService.getDocument(req.params.id, req.user.workspaceId);

      if (!doc || !doc.currentVersion) {
        return res.status(404).json({
          error: {
            code: 'DOCUMENT_NOT_FOUND',
            message: 'Document or document version not found.',
            requestId: req.id,
          },
        });
      }

      const signed = await storageService.createLiveSignedDownloadUrl(
        doc.currentVersion.storagePath,
        doc.title
      );

      res.json({
        success: true,
        data: {
          downloadUrl: signed.downloadUrl,
          filename: doc.title,
          expiresAt: signed.expiresAt,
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
   * DELETE /api/v1/documents/:id
   * Deletes a document and cleans up associated storage and derived data.
   */
  router.delete('/:id', authMiddleware, async (req, res, next) => {
    try {
      const success = await documentService.deleteDocument(req.params.id, req.user.workspaceId);

      if (!success) {
        return res.status(404).json({
          error: {
            code: 'DOCUMENT_NOT_FOUND',
            message: 'Document not found or already deleted.',
            requestId: req.id,
          },
        });
      }

      res.json({
        success: true,
        data: { message: `Document ${req.params.id} and derived artifacts deleted successfully.` },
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
   * GET /api/v1/documents
   * Lists all documents in the active workspace.
   */
  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
      const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
      const docs = await documentService.listDocuments(req.user.workspaceId, { limit, offset });

      res.json({
        success: true,
        data: { documents: docs, count: docs.length, limit, offset },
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

module.exports = { createDocumentsRouter };
