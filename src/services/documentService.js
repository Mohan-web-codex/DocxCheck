/**
 * DocxCheck - Document & Version Management Service
 * Manages multi-tenant documents, version metadata, extracted page text,
 * and authorized deletion/retrieval with workspace isolation.
 * Persists to Supabase PostgreSQL with in-memory fallback.
 */

const crypto = require('crypto');
const { getPool, isLiveDbEnabled, clampLimit } = require('../db/pool');
const { storageService } = require('./storageService');
const { chunkingService } = require('./chunkingService');

class DocumentService {
  constructor() {
    this.documents = new Map(); // docId -> docRecord
    this.versions = new Map(); // versionId -> versionRecord
    this.pages = new Map(); // pageId -> pageRecord
  }

  /**
   * Creates a new document entity within a workspace.
   */
  async createDocument(workspaceId, ownerUserId, { title, fileType = 'pdf' }) {
    const documentId = crypto.randomUUID();
    const now = new Date().toISOString();

    const doc = {
      id: documentId,
      workspaceId,
      ownerUserId,
      title: title || 'Untitled Document',
      fileType,
      currentVersionNumber: 1,
      currentVersionId: null,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    };

    this.documents.set(documentId, doc);

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        try {
          await pool.query(
            `INSERT INTO documents (id, workspace_id, owner_user_id, title, file_type, current_version_number, is_deleted)
             VALUES ($1, $2, $3, $4, $5, 1, false);`,
            [documentId, workspaceId, ownerUserId, doc.title, fileType]
          );
        } catch (dbErr) {
          console.error('[DocumentService] DB createDocument error:', dbErr.message);
        }
      }
    }

    return doc;
  }

  /**
   * Creates an immutable version record for a document.
   */
  async createDocumentVersion(documentId, workspaceId, {
    versionNumber = 1,
    sha256,
    storagePath,
    fileSizeBytes,
    pageCount = 0,
    detectedLanguage = 'en',
    ocrApplied = false,
  }) {
    const versionId = crypto.randomUUID();
    const now = new Date().toISOString();

    const version = {
      id: versionId,
      documentId,
      workspaceId,
      versionNumber,
      sha256: sha256 || '0'.repeat(64),
      storagePath,
      fileSizeBytes: fileSizeBytes || 0,
      pageCount: pageCount || 0,
      detectedLanguage: detectedLanguage || 'en',
      ocrApplied: ocrApplied || false,
      extractedPages: [],
      fullText: '',
      status: 'quarantined',
      createdAt: now,
    };

    this.versions.set(versionId, version);

    // Update document's current version pointer in memory
    const doc = this.documents.get(documentId);
    if (doc) {
      doc.currentVersionId = versionId;
      doc.currentVersionNumber = versionNumber;
      doc.updatedAt = now;
    }

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        try {
          await pool.query(
            `INSERT INTO document_versions (
               id, document_id, workspace_id, version_number, sha256, storage_path,
               file_size_bytes, page_count, detected_language, ocr_applied
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);`,
            [
              versionId,
              documentId,
              workspaceId,
              versionNumber,
              version.sha256,
              storagePath || '',
              version.fileSizeBytes,
              version.pageCount,
              version.detectedLanguage,
              version.ocrApplied,
            ]
          );

          await pool.query(
            `UPDATE documents
             SET current_version_number = $1, updated_at = NOW()
             WHERE id = $2;`,
            [versionNumber, documentId]
          );
        } catch (dbErr) {
          console.error('[DocumentService] DB createDocumentVersion error:', dbErr.message);
        }
      }
    }

    return version;
  }

  /**
   * Retrieves a document with its current version, verifying workspace scope.
   */
  async getDocument(documentId, workspaceId) {
    let doc = this.documents.get(documentId);

    if (isLiveDbEnabled()) {
      const pool = getPool();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId);

      if (pool && isUuid && !doc) {
        try {
          const docRes = await pool.query(
            `SELECT id, workspace_id, owner_user_id, title, file_type,
                    current_version_number, is_deleted, created_at, updated_at
             FROM documents
             WHERE id = $1 AND is_deleted = false;`,
            [documentId]
          );
          if (docRes.rows.length > 0) {
            const row = docRes.rows[0];
            doc = {
              id: row.id,
              workspaceId: row.workspace_id,
              ownerUserId: row.owner_user_id,
              title: row.title,
              fileType: row.file_type,
              currentVersionNumber: row.current_version_number,
              currentVersionId: null,
              isDeleted: row.is_deleted,
              createdAt: row.created_at,
              updatedAt: row.updated_at,
            };
            this.documents.set(documentId, doc);
          }
        } catch (dbErr) {
          console.error('[DocumentService] DB getDocument error:', dbErr.message);
        }
      }
    }

    if (!doc || doc.isDeleted) return null;

    // Strict Tenant Isolation check: fail closed
    if (doc.workspaceId !== workspaceId) {
      const err = new Error('Access denied: Document does not belong to your workspace.');
      err.code = 'FORBIDDEN_WORKSPACE_ACCESS';
      err.statusCode = 403;
      throw err;
    }

    let currentVersion = doc.currentVersionId ? this.versions.get(doc.currentVersionId) : null;

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool && !currentVersion) {
        try {
          const verRes = await pool.query(
            `SELECT id, document_id, workspace_id, version_number, sha256, storage_path,
                    file_size_bytes, page_count, detected_language, ocr_applied, created_at
             FROM document_versions
             WHERE document_id = $1 AND workspace_id = $2
             ORDER BY version_number DESC LIMIT 1;`,
            [documentId, workspaceId]
          );
          if (verRes.rows.length > 0) {
            const vRow = verRes.rows[0];
            currentVersion = {
              id: vRow.id,
              documentId: vRow.document_id,
              workspaceId: vRow.workspace_id,
              versionNumber: vRow.version_number,
              sha256: vRow.sha256,
              storagePath: vRow.storage_path,
              fileSizeBytes: vRow.file_size_bytes,
              pageCount: vRow.page_count,
              detectedLanguage: vRow.detected_language,
              ocrApplied: vRow.ocr_applied,
              extractedPages: [],
              fullText: '',
              status: 'extracted',
              createdAt: vRow.created_at,
            };
            doc.currentVersionId = vRow.id;
            this.versions.set(vRow.id, currentVersion);
          }
        } catch (dbErr) {
          console.error('[DocumentService] DB getVersion error:', dbErr.message);
        }
      }

      if (currentVersion && pool && currentVersion.extractedPages.length === 0) {
        try {
          const pagesRes = await pool.query(
            `SELECT id, document_version_id, page_number, raw_text, has_handwriting,
                    ocr_applied, ocr_confidence, ocr_low_confidence_spans, created_at
             FROM document_pages
             WHERE document_version_id = $1
             ORDER BY page_number ASC
             LIMIT 250;`,
            [currentVersion.id]
          );
          if (pagesRes.rows.length > 0) {
            currentVersion.extractedPages = pagesRes.rows.map((p) => ({
              id: p.id,
              documentVersionId: p.document_version_id,
              pageNumber: p.page_number,
              rawText: p.raw_text,
              charCount: (p.raw_text || '').length,
              hasHandwriting: p.has_handwriting,
              ocrApplied: Boolean(p.ocr_applied),
              ocrConfidence: p.ocr_confidence !== null && p.ocr_confidence !== undefined ? Number(p.ocr_confidence) : null,
              ocrLowConfidenceSpans: Array.isArray(p.ocr_low_confidence_spans) ? p.ocr_low_confidence_spans : [],
              createdAt: p.created_at,
            }));
            currentVersion.fullText = currentVersion.extractedPages.map((p) => p.rawText).join('\n');
          }
        } catch (dbErr) {
          console.error('[DocumentService] DB getPages error:', dbErr.message);
        }
      }
    }

    return {
      ...doc,
      currentVersion,
    };
  }

  /**
   * Stores extracted pages and assembled full text for a document version.
   */
  async saveExtractedPages(versionId, pages = [], fullText = '', ocrMeta = {}) {
    const version = this.versions.get(versionId);

    const savedPages = [];
    const pool = isLiveDbEnabled() ? getPool() : null;
    const anyPageOcr = Boolean(ocrMeta.ocrApplied) || pages.some((p) => Boolean(p.ocrApplied));

    for (const p of pages) {
      const pageId = crypto.randomUUID();
      const pageOcrApplied = Boolean(p.ocrApplied);
      const pageOcrConfidence =
        p.ocrConfidence !== undefined && p.ocrConfidence !== null ? Number(p.ocrConfidence) : null;
      const pageLowConfSpans = Array.isArray(p.ocrLowConfidenceSpans) ? p.ocrLowConfidenceSpans : [];
      const needsOcrReview = Boolean(p.needsOcrReview);
      const ocrWarning = p.ocrWarning ? String(p.ocrWarning) : null;

      const pageRecord = {
        id: pageId,
        documentVersionId: versionId,
        pageNumber: p.pageNumber || 1,
        rawText: p.rawText || '',
        charCount: p.charCount || (p.rawText ? p.rawText.length : 0),
        hasHandwriting: Boolean(p.hasHandwriting),
        ocrApplied: pageOcrApplied,
        ocrConfidence: pageOcrConfidence,
        ocrLowConfidenceSpans: pageLowConfSpans,
        needsOcrReview,
        ocrWarning,
        createdAt: new Date().toISOString(),
      };
      this.pages.set(pageId, pageRecord);
      savedPages.push(pageRecord);

      if (pool) {
        try {
          await pool.query(
            `INSERT INTO document_pages (
               id, document_version_id, page_number, raw_text, normalized_text,
               has_handwriting, ocr_applied, ocr_confidence, ocr_low_confidence_spans,
               needs_ocr_review, ocr_warning
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
             ON CONFLICT (document_version_id, page_number)
             DO UPDATE SET
               raw_text = $4,
               normalized_text = $5,
               has_handwriting = $6,
               ocr_applied = $7,
               ocr_confidence = $8,
               ocr_low_confidence_spans = $9::jsonb,
               needs_ocr_review = $10,
               ocr_warning = $11;`,
            [
              pageId,
              versionId,
              pageRecord.pageNumber,
              pageRecord.rawText,
              pageRecord.rawText,
              pageRecord.hasHandwriting,
              pageRecord.ocrApplied,
              pageRecord.ocrConfidence,
              JSON.stringify(pageRecord.ocrLowConfidenceSpans),
              pageRecord.needsOcrReview,
              pageRecord.ocrWarning,
            ]
          );
        } catch (dbErr) {
          console.error('[DocumentService] DB insert page error:', dbErr.message);
        }
      }
    }

    const versionOcrConf =
      ocrMeta.ocrConfidence !== undefined && ocrMeta.ocrConfidence !== null
        ? Number(ocrMeta.ocrConfidence)
        : null;

    if (version) {
      version.extractedPages = savedPages;
      version.fullText = fullText;
      version.pageCount = pages.length > 0 ? pages.length : 1;
      version.ocrApplied = anyPageOcr;
      version.ocrConfidence = versionOcrConf;
      version.status = 'extracted';
    }

    if (pool) {
      try {
        await pool.query(
          `UPDATE document_versions
           SET page_count = $1,
               ocr_applied = $2,
               ocr_confidence = COALESCE($3, ocr_confidence)
           WHERE id = $4;`,
          [pages.length > 0 ? pages.length : 1, anyPageOcr, versionOcrConf, versionId]
        );
      } catch (dbErr) {
        console.error('[DocumentService] DB update version pageCount error:', dbErr.message);
      }
    }

    return version || {
      id: versionId,
      extractedPages: savedPages,
      fullText,
      ocrApplied: anyPageOcr,
      ocrConfidence: versionOcrConf,
      status: 'extracted',
    };
  }

  /**
   * Retrieves extracted pages for a document version, verifying workspace ownership.
   */
  async getExtractedPages(documentId, workspaceId) {
    const doc = await this.getDocument(documentId, workspaceId);
    if (!doc || !doc.currentVersion) return [];

    return doc.currentVersion.extractedPages || [];
  }

  /**
   * Deletes a document and its associated versions, pages, and storage artifacts.
   */
  async deleteDocument(documentId, workspaceId) {
    const doc = await this.getDocument(documentId, workspaceId);
    if (!doc) return false;

    // Retrieve underlying raw record and mark deleted
    const rawDoc = this.documents.get(documentId);
    if (rawDoc) {
      rawDoc.isDeleted = true;
      rawDoc.updatedAt = new Date().toISOString();
    }

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        try {
          const verRows = await pool.query(
            `SELECT version_number, sha256, storage_path FROM document_versions WHERE document_id = $1 AND workspace_id = $2;`,
            [documentId, workspaceId]
          );
          const storageDeletes = [];
          for (const vr of verRows.rows) {
            if (vr.storage_path) {
              storageDeletes.push(storageService.deleteObject('documents-private', vr.storage_path).catch(() => {}));
              storageDeletes.push(storageService.deleteObject('quarantine-private', vr.storage_path).catch(() => {}));
            }
            if (vr.version_number && vr.sha256) {
              const permPath = `documents/${workspaceId}/${documentId}/v${vr.version_number}/${vr.sha256}.bin`;
              storageDeletes.push(storageService.deleteObject('documents-private', permPath).catch(() => {}));
            }
          }
          await Promise.allSettled([
            ...storageDeletes,
            pool.query(
              `UPDATE documents SET is_deleted = true, updated_at = NOW() WHERE id = $1 AND workspace_id = $2;`,
              [documentId, workspaceId]
            ),
          ]);
        } catch (dbErr) {
          console.error('[DocumentService] DB deleteDocument error:', dbErr.message);
        }
      }
    }

    // Clean up derived document chunks
    await chunkingService.deleteChunksForDocument(documentId);

    // Clean up storage objects and derived in-memory version/page records cleanly
    for (const [vId, ver] of this.versions.entries()) {
      if (ver.documentId === documentId) {
        if (ver.storagePath) {
          await storageService.deleteObject('documents-private', ver.storagePath);
          await storageService.deleteObject('quarantine-private', ver.storagePath);
        }
        if (ver.versionNumber && ver.sha256) {
          const permPath = `documents/${workspaceId}/${documentId}/v${ver.versionNumber}/${ver.sha256}.bin`;
          await storageService.deleteObject('documents-private', permPath);
        }
        for (const [pId, pRec] of this.pages.entries()) {
          if (pRec.documentVersionId === vId) this.pages.delete(pId);
        }
        this.versions.delete(vId);
      }
    }

    return true;
  }

  /**
   * Lists non-deleted documents in a workspace in a single joined metadata query
   * (eliminates 3N+1 queries and avoids loading full extracted page strings during list).
   */
  async listDocuments(workspaceId, { limit = 50, offset = 0 } = {}) {
    const safeLimit = clampLimit(limit, 50, 100);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        try {
          const res = await pool.query(
            `SELECT d.id, d.workspace_id, d.owner_user_id, d.title, d.file_type,
                    d.current_version_number, d.is_deleted, d.created_at, d.updated_at,
                    dv.id AS version_id, dv.version_number, dv.sha256, dv.storage_path,
                    dv.file_size_bytes, dv.page_count, dv.detected_language, dv.ocr_applied,
                    dv.created_at AS version_created_at
             FROM documents d
             LEFT JOIN LATERAL (
               SELECT id, version_number, sha256, storage_path, file_size_bytes,
                      page_count, detected_language, ocr_applied, created_at
               FROM document_versions
               WHERE document_id = d.id AND workspace_id = $1
               ORDER BY version_number DESC
               LIMIT 1
             ) dv ON TRUE
             WHERE d.workspace_id = $1 AND d.is_deleted = false
             ORDER BY d.created_at DESC
             LIMIT $2 OFFSET $3;`,
            [workspaceId, safeLimit, safeOffset]
          );
          return res.rows.map((row) => ({
            id: row.id,
            workspaceId: row.workspace_id,
            ownerUserId: row.owner_user_id,
            title: row.title,
            fileType: row.file_type,
            currentVersionNumber: row.current_version_number,
            currentVersionId: row.version_id || null,
            isDeleted: row.is_deleted,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            currentVersion: row.version_id
              ? {
                  id: row.version_id,
                  documentId: row.id,
                  workspaceId: row.workspace_id,
                  versionNumber: row.version_number,
                  sha256: row.sha256,
                  storagePath: row.storage_path,
                  fileSizeBytes: row.file_size_bytes,
                  pageCount: row.page_count,
                  detectedLanguage: row.detected_language,
                  ocrApplied: row.ocr_applied,
                  status: 'extracted',
                  createdAt: row.version_created_at,
                }
              : null,
          }));
        } catch (dbErr) {
          console.error('[DocumentService] DB listDocuments error:', dbErr.message);
        }
      }
    }

    const results = [];
    for (const doc of this.documents.values()) {
      if (doc.workspaceId === workspaceId && !doc.isDeleted) {
        const currentVersion = doc.currentVersionId ? this.versions.get(doc.currentVersionId) : null;
        results.push({
          ...doc,
          currentVersion,
        });
      }
    }
    return results
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(safeOffset, safeOffset + safeLimit);
  }
}

const documentService = new DocumentService();

module.exports = {
  DocumentService,
  documentService,
};
