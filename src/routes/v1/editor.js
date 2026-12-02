/**
 * DocxCheck - V1 Online Editor & Diff-Based AI Revision Route Handler
 */

const express = require('express');
const { editorService } = require('../../services/editorService');

function createEditorRouter(authMiddleware) {
  const router = express.Router();

  /**
   * GET /api/v1/editor/:documentId
   * Loads latest editable HTML/text + immutable v1 + derived editor_revisions.
   */
  router.get('/:documentId', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const state = await editorService.getEditorState(req.params.documentId, workspaceId);

      res.json({
        success: true,
        data: state,
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/editor/:documentId/propose-edit
   * Returns a diff-based AI proposal WITHOUT mutating the stored document or v1.
   */
  router.post('/:documentId/propose-edit', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const { selectedText, instruction, action } = req.body || {};

      const proposal = await editorService.proposeEdit(req.params.documentId, workspaceId, {
        selectedText,
        instruction,
        action,
      });

      res.json({
        success: true,
        data: proposal,
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/editor/:documentId/revisions
   * Saves an explicitly accepted revision into editor_revisions (v1 stays immutable).
   */
  router.post('/:documentId/revisions', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const { title, contentHtml, contentText, aiChangeSummary, baseVersionId } = req.body || {};

      const revision = await editorService.saveRevision(req.params.documentId, workspaceId, {
        title,
        contentHtml,
        contentText,
        aiChangeSummary,
        baseVersionId,
      });

      res.status(201).json({
        success: true,
        data: { revision },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/editor/:documentId/restore/:revisionId
   * Restores an earlier revision (or v1) as a new derived revision.
   */
  router.post('/:documentId/restore/:revisionId', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const revision = await editorService.restoreRevision(
        req.params.documentId,
        workspaceId,
        req.params.revisionId
      );

      res.status(201).json({
        success: true,
        data: { revision },
        meta: { requestId: req.id, timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/v1/editor/:documentId/export?format=docx|pdf|html|md
   */
  router.get('/:documentId/export', authMiddleware, async (req, res, next) => {
    try {
      const workspaceId = req.user.workspaceId;
      const format = req.query.format || 'docx';
      const exported = await editorService.exportRevision(
        req.params.documentId,
        workspaceId,
        format
      );

      const buf = Buffer.isBuffer(exported.buffer) ? exported.buffer : Buffer.from(String(exported.buffer || ''), 'utf8');
      res.setHeader('Content-Type', exported.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createEditorRouter };
