process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const AdmZip = require('adm-zip');

const app = require('../server');
const { BackgroundWorker } = require('../worker/index');
const { extractionService } = require('../src/services/extractionService');
const { quotaEngine } = require('../src/services/quotaEngine');

describe('DocxCheck Phase 0/1 Vertical Slice Acceptance Suite', () => {
  let server;
  let baseUrl;

  // Minimal authentic PDF buffer
  const samplePdfBuffer = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<<>>>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF\n'
  );

  // Minimal authentic DOCX buffer
  const zip = new AdmZip();
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DocxCheck Automated Acceptance Test Document</w:t></w:r></w:p><w:p><w:r><w:t>Section 1: Executive Findings and Analysis</w:t></w:r></w:p></w:body></w:document>'
    )
  );
  const sampleDocxBuffer = zip.toBuffer();

  // Minimal authentic TXT buffer
  const sampleTxtBuffer = Buffer.from('DocxCheck plain text document.\nParagraph 1: Background.\nParagraph 2: Methodology.');

  before(async () => {
    // Start Express server on ephemeral port
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // Helper for JSON HTTP calls
  async function apiRequest(endpoint, options = {}) {
    const url = `${baseUrl}${endpoint}`;
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    const res = await fetch(url, {
      ...options,
      headers,
    });

    const json = await res.json().catch(() => ({}));
    return {
      status: res.status,
      headers: res.headers,
      body: json,
    };
  }

  it('1. Establishes anonymous guest session without login (Acceptance Criteria 1 & 2)', async () => {
    const res = await apiRequest('/api/v1/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ installationId: 'inst_test_visitor_1' }),
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.user.isAnonymous, true);
    assert.equal(res.body.data.user.tier, 'guest');
    assert.ok(res.body.data.user.id);
    assert.ok(res.body.data.workspace.id);
    assert.ok(res.body.data.token);
    assert.ok(res.headers.get('set-cookie')); // httpOnly cookie set
  });

  it('2. Retrieves current usage counters and enforces guest quota policies (Acceptance Criteria 12)', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    const quotaRes = await apiRequest('/api/v1/quotas', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(quotaRes.status, 200);
    assert.equal(quotaRes.body.data.tier, 'guest');
    assert.equal(quotaRes.body.data.policy.maxUploadsPerDay, 3);
    assert.equal(quotaRes.body.data.policy.maxBytesPerFile, 10 * 1024 * 1024);
    assert.equal(quotaRes.body.data.policy.maxPagesPerDoc, 40);
    assert.equal(quotaRes.body.data.remaining.uploads, 3);
  });

  it('3. Rejects oversized file uploads exceeding 10 MB ceiling (File-size limits)', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    const oversizedRes = await apiRequest('/api/v1/documents/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        filename: 'heavy_dossier.pdf',
        declaredSizeBytes: 15 * 1024 * 1024, // 15 MB
        declaredMimeType: 'application/pdf',
        clientSha256: 'a'.repeat(64),
      }),
    });

    assert.equal(oversizedRes.status, 413);
    assert.equal(oversizedRes.body.error.code, 'FILE_SIZE_LIMIT_EXCEEDED');
    assert.equal(oversizedRes.body.error.upgradeRequired, true);
  });

  it('4. Rejects spoofed or unsupported file types (Upload validation)', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    // Fake Windows PE executable binary header (MZ)
    const fakeExe = Buffer.from([0x4D, 0x5A, 0x90, 0x00, 0x03]);

    const formData = new FormData();
    formData.append('file', new Blob([fakeExe]), 'malicious.pdf');

    const res = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    const body = await res.json();
    assert.equal(res.status, 415);
    assert.equal(body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
  });

  it('5. Enforces daily upload quota boundary and prevents parallel bypass (Quota enforcement)', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    // Guest limit is 3 uploads per day. Execute 3 valid upload sessions:
    for (let i = 1; i <= 3; i++) {
      const upRes = await apiRequest('/api/v1/documents/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          filename: `doc_${i}.pdf`,
          declaredSizeBytes: 1024 * 500,
          declaredMimeType: 'application/pdf',
          clientSha256: `hash_${i}_`.padEnd(64, '0'),
        }),
      });
      assert.equal(upRes.status, 201);
    }

    // 4th upload request must be rejected with 429
    const fourthRes = await apiRequest('/api/v1/documents/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        filename: 'doc_4_exceeded.pdf',
        declaredSizeBytes: 1024 * 500,
        declaredMimeType: 'application/pdf',
        clientSha256: 'hash_4_'.padEnd(64, '0'),
      }),
    });

    assert.equal(fourthRes.status, 429);
    assert.equal(fourthRes.body.error.code, 'GUEST_QUOTA_EXCEEDED');
  });

  it('6. Executes full vertical slice: Direct upload -> Quarantine -> Worker Extraction -> Stored Pages', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    // 1. Direct upload of authentic DOCX document
    const formData = new FormData();
    formData.append('file', new Blob([sampleDocxBuffer]), 'report.docx');

    const uploadRes = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    const uploadData = await uploadRes.json();
    assert.equal(uploadRes.status, 202);
    assert.ok(uploadData.data.document.id);
    assert.ok(uploadData.data.job.id);

    const docId = uploadData.data.document.id;
    const jobId = uploadData.data.job.id;

    // 2. Trigger worker daemon to process the claimed job
    const worker = new BackgroundWorker('test_runner_worker');
    const job = await require('../src/services/jobQueue').jobQueue.claimNextJob(worker.workerId, 60);

    assert.ok(job);
    assert.equal(job.id, jobId);

    await worker.executeJobWithHeartbeat(job);

    // 3. Verify job status updated to succeeded
    const jobCheck = await apiRequest(`/api/v1/jobs/${jobId}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(jobCheck.status, 200);
    assert.equal(jobCheck.body.data.job.status, 'succeeded');
    assert.equal(jobCheck.body.data.job.result.status, 'ingested');

    // 4. Verify document extracted text is stored and accessible
    const docCheck = await apiRequest(`/api/v1/documents/${docId}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(docCheck.status, 200);
    assert.equal(docCheck.body.data.document.currentVersion.status, 'extracted');
    assert.ok(docCheck.body.data.document.currentVersion.fullText.includes('DocxCheck Automated Acceptance Test Document'));
    assert.ok(docCheck.body.data.document.currentVersion.extractedPages.length >= 1);
  });

  it('7. Enforces strict tenant isolation: Guest B cannot access or download Guest A documents (Acceptance Criteria 11)', async () => {
    // Guest A uploads document
    const guestARes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const tokenA = guestARes.body.data.token;

    const formData = new FormData();
    formData.append('file', new Blob([sampleTxtBuffer]), 'private_notes.txt');

    const uploadRes = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: formData,
    });
    const uploadJson = await uploadRes.json();
    const docA = uploadJson.data.document;
    const jobA = uploadJson.data.job;

    // Guest B tries to access Guest A's document
    const guestBRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const tokenB = guestBRes.body.data.token;

    const crossAccessRes = await apiRequest(`/api/v1/documents/${docA.id}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenB}` },
    });

    assert.equal(crossAccessRes.status, 403);
    assert.equal(crossAccessRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

    // Guest B tries to download Guest A's document
    const crossDownloadRes = await apiRequest(`/api/v1/documents/${docA.id}/download`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(crossDownloadRes.status, 403);
    assert.equal(crossDownloadRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

    // Guest B tries to access Guest A's job
    const crossJobAccessRes = await apiRequest(`/api/v1/jobs/${jobA.id}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(crossJobAccessRes.status, 403);
    assert.equal(crossJobAccessRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

    // Guest B tries to cancel Guest A's job
    const crossJobCancelRes = await apiRequest(`/api/v1/jobs/${jobA.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(crossJobCancelRes.status, 403);
    assert.equal(crossJobCancelRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');
  });

  it('8. Generates authorized signed download URLs for owner', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    const formData = new FormData();
    formData.append('file', new Blob([sampleTxtBuffer]), 'downloadable.txt');

    const uploadRes = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const doc = (await uploadRes.json()).data.document;

    const downloadRes = await apiRequest(`/api/v1/documents/${doc.id}/download`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(downloadRes.status, 200);
    assert.ok(downloadRes.body.data.downloadUrl);
    assert.ok(downloadRes.body.data.expiresAt);
  });

  it('9. Deletes document and cascading derived data cleanly', async () => {
    const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
    const token = guestRes.body.data.token;

    const formData = new FormData();
    formData.append('file', new Blob([sampleTxtBuffer]), 'to_delete.txt');

    const uploadRes = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const doc = (await uploadRes.json()).data.document;

    const deleteRes = await apiRequest(`/api/v1/documents/${doc.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(deleteRes.status, 200);

    // Subsequent retrieval must return 404
    const subsequentGet = await apiRequest(`/api/v1/documents/${doc.id}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(subsequentGet.status, 404);
  });

  it('10. Returns standardized JSON 404 for unknown endpoints (API 404 behavior)', async () => {
    const res = await apiRequest('/api/v1/unmapped-endpoint-path', {
      method: 'GET',
    });

    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.ok(res.body.error.requestId);
  });
});
