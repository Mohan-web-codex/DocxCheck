/**
 * DocxCheck - Document & Version Management Service
 * Manages multi-tenant documents, version metadata, extracted page text,
 * and authorized deletion/retrieval with workspace isolation.
 */

const crypto = require('crypto');
const { storageService } = require('./storageService');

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
      sha256,
      storagePath,
      fileSizeBytes,
      pageCount,
      detectedLanguage,
      ocrApplied,
      extractedPages: [],
      fullText: '',
      status: 'quarantined', // 'quarantined', 'processing', 'extracted', 'failed'
      createdAt: now,
    };

    this.versions.set(versionId, version);

    // Update document's current version pointer
    const doc = this.documents.get(documentId);
    if (doc) {
      doc.currentVersionId = versionId;
      doc.currentVersionNumber = versionNumber;
      doc.updatedAt = now;
    }

    return version;
  }

  /**
   * Retrieves a document with its current version, verifying workspace scope.
   */
  async getDocument(documentId, workspaceId) {
    const doc = this.documents.get(documentId);
    if (!doc || doc.isDeleted) return null;

    // Strict Tenant Isolation check
    if (doc.workspaceId !== workspaceId) {
      const err = new Error('Access denied: Document does not belong to your workspace.');
      err.code = 'FORBIDDEN_WORKSPACE_ACCESS';
      err.statusCode = 403;
      throw err;
    }

    const currentVersion = doc.currentVersionId ? this.versions.get(doc.currentVersionId) : null;
    return {
      ...doc,
      currentVersion,
    };
  }

  /**
   * Stores extracted pages and assembled full text for a document version.
   */
  async saveExtractedPages(versionId, pages = [], fullText = '') {
    const version = this.versions.get(versionId);
    if (!version) {
      throw new Error(`Version ${versionId} not found.`);
    }

    const savedPages = [];
    for (const p of pages) {
      const pageId = crypto.randomUUID();
      const pageRecord = {
        id: pageId,
        documentVersionId: versionId,
        pageNumber: p.pageNumber || 1,
        rawText: p.rawText || '',
        charCount: p.charCount || (p.rawText ? p.rawText.length : 0),
        hasHandwriting: Boolean(p.hasHandwriting),
        createdAt: new Date().toISOString(),
      };
      this.pages.set(pageId, pageRecord);
      savedPages.push(pageRecord);
    }

    version.extractedPages = savedPages;
    version.fullText = fullText;
    version.pageCount = pages.length > 0 ? pages.length : 1;
    version.status = 'extracted';

    return version;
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

    // Clean up storage objects associated with versions
    for (const [vId, ver] of this.versions.entries()) {
      if (ver.documentId === documentId) {
        if (ver.storagePath) {
          await storageService.deleteObject('documents-private', ver.storagePath);
          await storageService.deleteObject('quarantine-private', ver.storagePath);
        }
      }
    }

    return true;
  }

  /**
   * Lists all non-deleted documents in a workspace.
   */
  async listDocuments(workspaceId) {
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
    return results;
  }
}

const documentService = new DocumentService();

module.exports = {
  DocumentService,
  documentService,
};
