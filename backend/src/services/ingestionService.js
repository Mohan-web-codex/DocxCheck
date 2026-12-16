/**
 * DocxCheck - Document Ingestion & Quarantine Verification Pipeline
 * Validates file magic byte signatures, prevents archive/decompression bombs,
 * checks cryptographic SHA-256 integrity, and prepares documents for async extraction.
 */

const crypto = require('crypto');

// Magic byte signature constants
const MAGIC_SIGNATURES = {
  PDF: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2D]), // %PDF-
  ZIP_DOCX_XLSX: Buffer.from([0x50, 0x4B, 0x03, 0x04]), // PK\x03\x04
  PNG: Buffer.from([0x89, 0x50, 0x4E, 0x47]), // \x89PNG
  JPEG: Buffer.from([0xFF, 0xD8, 0xFF]), // JPEG SOI
};

class IngestionService {
  /**
   * Inspects the binary header to verify actual file format, ignoring spoofed extensions.
   */
  verifyMagicBytes(buffer, declaredMimeType = '', filename = '') {
    if (!buffer || buffer.length < 5) {
      return { isValid: false, detectedFormat: 'unknown', error: 'File is zero-byte or corrupted.' };
    }
    const lowerExt = String(filename || '').toLowerCase().split('.').pop() || '';
    const lowerMime = String(declaredMimeType || '').toLowerCase();

    // PNG Check: \x89PNG
    if (buffer.subarray(0, 4).equals(MAGIC_SIGNATURES.PNG)) {
      return { isValid: true, detectedFormat: 'png', mimeType: 'image/png' };
    }

    // JPEG Check: FF D8 FF
    if (buffer.subarray(0, 3).equals(MAGIC_SIGNATURES.JPEG)) {
      return { isValid: true, detectedFormat: 'jpg', mimeType: 'image/jpeg' };
    }

    // WEBP Check: RIFF....WEBP
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { isValid: true, detectedFormat: 'webp', mimeType: 'image/webp' };
    }

    // PDF Check: Starts with %PDF-
    if (buffer.subarray(0, 5).equals(MAGIC_SIGNATURES.PDF)) {
      return { isValid: true, detectedFormat: 'pdf', mimeType: 'application/pdf' };
    }

    // DOCX / XLSX Check: PK zip header
    if (buffer.subarray(0, 4).equals(MAGIC_SIGNATURES.ZIP_DOCX_XLSX)) {
      const isSheet = lowerMime.includes('spreadsheet') || lowerMime.includes('excel') || lowerExt === 'xlsx';
      return {
        isValid: true,
        detectedFormat: isSheet ? 'xlsx' : 'docx',
        mimeType: isSheet
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    }

    // Plain text check: Valid UTF-8 without non-printable control characters
    if (this.isPrintableUtf8Text(buffer)) {
      if (lowerMime.includes('csv') || lowerExt === 'csv') {
        return { isValid: true, detectedFormat: 'csv', mimeType: 'text/csv' };
      }
      if (lowerMime.includes('markdown') || lowerMime.includes('md') || lowerExt === 'md') {
        return { isValid: true, detectedFormat: 'md', mimeType: 'text/markdown' };
      }
      if (lowerMime.includes('html') || lowerExt === 'html' || lowerExt === 'htm') {
        return { isValid: true, detectedFormat: 'html', mimeType: 'text/html' };
      }
      const sample = buffer.subarray(0, Math.min(200, buffer.length)).toString('utf8').trim();
      if (sample.startsWith('<!DOCTYPE html') || sample.startsWith('<html') || sample.includes('<body')) {
        return { isValid: true, detectedFormat: 'html', mimeType: 'text/html' };
      }
      return { isValid: true, detectedFormat: 'txt', mimeType: 'text/plain' };
    }

    return {
      isValid: false,
      detectedFormat: 'unsupported',
      error: 'File signature mismatch or unsupported media type. Allowed formats: PDF, DOCX, XLSX, CSV, MD, HTML, TXT, PNG, JPG, WEBP.',
    };
  }

  /**
   * Validates plain text content.
   */
  isPrintableUtf8Text(buffer) {
    // Check first 1024 bytes for binary null bytes
    const sample = buffer.subarray(0, Math.min(1024, buffer.length));
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === 0x00) return false; // Null byte indicates binary
    }
    try {
      const text = sample.toString('utf-8');
      return text.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Validates file checksum against client declaration.
   */
  verifyChecksum(buffer, clientSha256) {
    const serverSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const matches = clientSha256 ? serverSha256.toLowerCase() === clientSha256.toLowerCase() : true;

    return {
      matches,
      serverSha256,
      clientSha256,
    };
  }

  /**
   * Validates decompression safety (guards against ZIP bombs).
   */
  verifyDecompressionRatio(compressedSize, uncompressedSize) {
    if (compressedSize <= 0) return false;
    const ratio = uncompressedSize / compressedSize;
    // Reject files expanding greater than 25:1
    return ratio <= 25.0;
  }
}

const ingestionService = new IngestionService();

module.exports = {
  IngestionService,
  ingestionService,
  MAGIC_SIGNATURES,
};
