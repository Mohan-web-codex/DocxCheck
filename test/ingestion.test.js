const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { IngestionService } = require('../src/services/ingestionService');
const { StorageService } = require('../src/services/storageService');

describe('Document Ingestion & Storage Pipeline', () => {
  const ingestion = new IngestionService();
  const storage = new StorageService();

  test('validates authentic PDF magic bytes (%PDF-)', () => {
    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample clinical protocol document...');
    const result = ingestion.verifyMagicBytes(validPdfBuffer, 'application/pdf');

    assert.equal(result.isValid, true);
    assert.equal(result.detectedFormat, 'pdf');
    assert.equal(result.mimeType, 'application/pdf');
  });

  test('validates authentic DOCX magic bytes (PK\\x03\\x04)', () => {
    const validDocxHeader = Buffer.from([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
    const result = ingestion.verifyMagicBytes(validDocxHeader, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    assert.equal(result.isValid, true);
    assert.equal(result.detectedFormat, 'docx');
  });

  test('rejects spoofed files (e.g. Linux ELF or Windows EXE disguised as PDF)', () => {
    // Windows PE EXE header: MZ (0x4D 0x5A)
    const spoofedExe = Buffer.from([0x4D, 0x5A, 0x90, 0x00, 0x03, 0x00]);
    const result = ingestion.verifyMagicBytes(spoofedExe, 'application/pdf');

    assert.equal(result.isValid, false);
    assert.match(result.error, /File signature mismatch/);
  });

  test('validates SHA-256 cryptographic checksum matching', () => {
    const fileContent = Buffer.from('DocxCheck verified forensic text stream.');
    const expectedHash = crypto.createHash('sha256').update(fileContent).digest('hex');

    const checkPass = ingestion.verifyChecksum(fileContent, expectedHash);
    assert.equal(checkPass.matches, true);
    assert.equal(checkPass.serverSha256, expectedHash);

    const checkFail = ingestion.verifyChecksum(fileContent, 'tampered_hash_00000000000000000000000000000000000000000000000000000000');
    assert.equal(checkFail.matches, false);
  });

  test('rejects decompression expansion ratios exceeding 25:1 (ZIP bomb guard)', () => {
    // 1 MB compressed expanding to 20 MB -> Ratio 20:1 (Allowed)
    assert.equal(ingestion.verifyDecompressionRatio(1024 * 1024, 20 * 1024 * 1024), true);

    // 1 MB compressed expanding to 100 MB -> Ratio 100:1 (Rejected)
    assert.equal(ingestion.verifyDecompressionRatio(1024 * 1024, 100 * 1024 * 1024), false);
  });

  test('manages signed quarantine upload session and promotion to permanent bucket', async () => {
    const workspaceId = 'ws_test_99';
    const sessionId = 'session_upload_42';
    const filename = 'contract_v1.pdf';

    const session = storage.generateSignedUploadUrl(workspaceId, sessionId, filename);
    assert.ok(session.uploadUrl.includes('quarantine-private'));
    assert.ok(session.storagePath.includes(sessionId));

    // Store in quarantine
    const pdfBytes = Buffer.from('%PDF-1.4\nTest Contract Content');
    await storage.putObject('quarantine-private', session.storagePath, pdfBytes);

    // Promote to immutable documents bucket
    const sha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');
    const promoted = await storage.promoteFromQuarantine(session.storagePath, workspaceId, 'doc_001', 1, sha256);

    assert.equal(promoted.bucket, 'documents-private');
    assert.ok(promoted.permanentPath.includes('v1'));

    // Verify file is in documents bucket and removed from quarantine
    const permanentObj = await storage.getObject('documents-private', promoted.permanentPath);
    assert.equal(permanentObj.size, pdfBytes.length);

    await assert.rejects(async () => {
      await storage.getObject('quarantine-private', session.storagePath);
    }, /not found in quarantine-private/);
  });
});
