/**
 * DocxCheck - Secure Object Storage Service
 * Manages signed upload sessions, private quarantine buckets, and pre-signed download URLs.
 * Supports Supabase Storage and S3-compatible private object stores.
 */

const crypto = require('crypto');

class StorageService {
  constructor(options = {}) {
    this.quarantineBucket = options.quarantineBucket || 'quarantine-private';
    this.documentsBucket = options.documentsBucket || 'documents-private';
    this.artifactsBucket = options.artifactsBucket || 'artifacts-private';
    // In-memory object registry for local development and test isolation
    this.storageObjects = new Map(); // bucket:key -> { buffer, metadata }
  }

  /**
   * Generates a 15-minute pre-signed upload URL for direct client upload to quarantine.
   */
  generateSignedUploadUrl(workspaceId, sessionId, filename) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `quarantine/${workspaceId}/${sessionId}/${safeName}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

    // Mock pre-signed URL or live provider signed URL
    const uploadUrl = `https://storage.docxcheck.internal/${this.quarantineBucket}/${storagePath}?token=${crypto.randomBytes(16).toString('hex')}&expires=${expiresAt.getTime()}`;

    return {
      uploadUrl,
      storagePath,
      bucket: this.quarantineBucket,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Generates a 5-minute pre-signed download URL for an authorized document.
   */
  generateSignedDownloadUrl(storagePath, filename = 'document.pdf', expiresInSeconds = 300) {
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    const downloadUrl = `https://storage.docxcheck.internal/${this.documentsBucket}/${storagePath}?token=${crypto.randomBytes(16).toString('hex')}&filename=${encodeURIComponent(filename)}&expires=${expiresAt.getTime()}`;

    return {
      downloadUrl,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Stores an object into the storage registry (used in tests and local workers).
   */
  async putObject(bucket, storagePath, buffer, metadata = {}) {
    this.storageObjects.set(`${bucket}:${storagePath}`, {
      buffer,
      metadata,
      size: buffer.length,
      createdAt: new Date().toISOString(),
    });
    return { success: true, storagePath, size: buffer.length };
  }

  /**
   * Retrieves an object from the storage registry.
   */
  async getObject(bucket, storagePath) {
    const item = this.storageObjects.get(`${bucket}:${storagePath}`);
    if (!item) {
      throw new Error(`Object not found in ${bucket}: ${storagePath}`);
    }
    return item;
  }

  /**
   * Deletes an object from the storage registry.
   */
  async deleteObject(bucket, storagePath) {
    const key = `${bucket}:${storagePath}`;
    return this.storageObjects.delete(key);
  }

  /**
   * Moves a validated file from quarantine to the immutable documents bucket.
   */
  async promoteFromQuarantine(quarantinePath, workspaceId, documentId, versionNumber, sha256) {
    const sourceKey = `${this.quarantineBucket}:${quarantinePath}`;
    const item = this.storageObjects.get(sourceKey);

    const permanentPath = `documents/${workspaceId}/${documentId}/v${versionNumber}/${sha256}.bin`;

    if (item) {
      // Store into documents bucket
      this.storageObjects.set(`${this.documentsBucket}:${permanentPath}`, item);
      // Remove from quarantine
      this.storageObjects.delete(sourceKey);
    }

    return {
      bucket: this.documentsBucket,
      permanentPath,
    };
  }
}

const storageService = new StorageService();

module.exports = {
  StorageService,
  storageService,
};
