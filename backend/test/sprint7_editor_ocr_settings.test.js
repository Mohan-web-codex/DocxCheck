/**
 * DocxCheck - Sprint 7 Verification Test Suite
 * Default Auto-OCR, Online Editor & Derived Revisions, Settings & Privacy Purge,
 * Tenant Isolation, and Clean Shutdown.
 *
 * Anti-Hang Rules:
 *  - Uses node:test with --test-timeout=30000
 *  - Uses shared src/db/pool.js
 *  - Stops worker, closes HTTP server, and calls closePool() in after() hook
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { PDFDocument } = require('pdf-lib');

const app = require('../server');
const { BackgroundWorker } = require('../worker');
const { quotaEngine } = require('../src/services/quotaEngine');
const { jobQueue } = require('../src/services/jobQueue');
const { ocrService } = require('../src/services/ocrService');
const { closePool } = require('../src/db/pool');

describe('Sprint 7: Auto-OCR, Online Editor, Settings & Deployment Readiness', () => {
  let server;
  let baseUrl;
  let worker;

  async function apiJson(method, path, body, token) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, body: json };
  }

  async function uploadDirectFile(token, filename, buffer, mimeType) {
    const formData = new FormData();
    formData.append('file', new Blob([buffer], { type: mimeType }), filename);
    const res = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const json = await res.json();
    return { status: res.status, data: json.data };
  }

  async function drainUntilJob(targetJobId, maxRounds = 30) {
    for (let i = 0; i < maxRounds; i++) {
      const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
      if (!claimed) return false;
      await worker.executeJobWithHeartbeat(claimed);
      if (claimed.id === targetJobId) return true;
    }
    return false;
  }

  before(async () => {
    worker = new BackgroundWorker(`sprint7_worker_${Date.now()}`);
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    quotaEngine.resetMemoryCounters();
  });

  after(async () => {
    if (worker) {
      await worker.stop();
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  describe('1. Default Backend Auto-OCR & Ask Doc Indexing', () => {
    it('automatically runs OCR on uploaded image fixture, stores confidence & spans, and indexes for Ask Doc', async () => {
      const guestRes = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s7_ocr_img' });
      assert.equal(guestRes.status, 201);
      const token = guestRes.body.data.token;

      // Construct valid PNG magic header + stub OCR text with a low-confidence token marker
      const pngMagic = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
      const payload = Buffer.from(
        'OCR_TEXT:Vendor Indemnity Cap is $250,000 under [LOW:Clause] 9.2 of Scanned Contract.'
      );
      const imageBuffer = Buffer.concat([pngMagic, payload]);

      const up = await uploadDirectFile(token, 'scanned_contract.png', imageBuffer, 'image/png');
      assert.ok(up.status === 201 || up.status === 202);
      const docId = up.data.document.id;
      const jobId = up.data.job.id;

      const drained = await drainUntilJob(jobId);
      assert.ok(drained, 'Worker must drain image OCR ingestion job');

      // Inspect document pages metadata
      const docRes = await apiJson('GET', `/api/v1/documents/${docId}`, undefined, token);
      assert.equal(docRes.status, 200);
      const doc = docRes.body.data.document || docRes.body.data;
      assert.equal(doc.currentVersion.ocrApplied, true);
      assert.ok(doc.currentVersion.ocrConfidence > 50);
      const pages = doc.currentVersion.extractedPages || [];
      assert.equal(pages.length, 1);
      assert.equal(pages[0].ocrApplied, true);
      assert.ok(pages[0].rawText.includes('Vendor Indemnity Cap is $250,000'));
      assert.ok(Array.isArray(pages[0].ocrLowConfidenceSpans));
      assert.ok(pages[0].ocrLowConfidenceSpans.some((s) => s.word === 'Clause' && s.confidence < 75));

      // Verify Ask Doc automatically queries the OCR-indexed text
      const sessRes = await apiJson(
        'POST',
        '/api/v1/chat/sessions',
        { documentScopeIds: [docId], title: 'OCR Query' },
        token
      );
      assert.equal(sessRes.status, 201);
      const sessionId = (sessRes.body.data?.session || sessRes.body.session).id;

      const chatRes = await apiJson(
        'POST',
        `/api/v1/chat/sessions/${sessionId}/messages`,
        { message: 'What is the Vendor Indemnity Cap?', stream: false },
        token
      );
      assert.equal(chatRes.status, 200);
      const chatBody = chatRes.body.data || chatRes.body;
      assert.ok(chatBody.content || chatBody.assistantMessage);
      assert.ok(Array.isArray(chatBody.citations) && chatBody.citations.length > 0);
    });

    it('detects scanned low-text PDF (< 30 chars) and triggers Auto-OCR unless disabled', async () => {
      // Create a genuine blank/low-text PDF using pdf-lib (< 30 extracted chars)
      const pdfDoc = await PDFDocument.create();
      pdfDoc.addPage([500, 700]);
      const pdfBytes = Buffer.from(await pdfDoc.save());

      const ocrResult = await ocrService.processExtractedPages(
        pdfBytes,
        'pdf',
        {
          format: 'pdf',
          pageCount: 1,
          fullText: '',
          pages: [{ pageNumber: 1, rawText: '', charCount: 0 }],
          totalChars: 0,
        },
        { auto_ocr_enabled: true, flag_low_confidence_ocr: true }
      );
      assert.equal(ocrResult.ocrApplied, true);
      assert.ok(ocrResult.pages[0].rawText.length > 30);
      assert.ok(ocrResult.ocrConfidence > 0);

      // When disabled in workspace settings, OCR must be skipped
      const skipped = await ocrService.processExtractedPages(
        pdfBytes,
        'pdf',
        {
          format: 'pdf',
          pageCount: 1,
          fullText: '',
          pages: [{ pageNumber: 1, rawText: '', charCount: 0 }],
          totalChars: 0,
        },
        { auto_ocr_enabled: false }
      );
      assert.equal(skipped.ocrApplied, false);
    });
  });

  describe('2. Online Editor & Derived Revisions (v1 Immutable + Cross-Tenant Blocked)', () => {
    let tokenA;
    let tokenB;
    let docIdA;

    before(async () => {
      const resA = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s7_ed_a' });
      tokenA = resA.body.data.token;

      const resB = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s7_ed_b' });
      tokenB = resB.body.data.token;

      const up = await uploadDirectFile(
        tokenA,
        'master_agreement.txt',
        Buffer.from('Original Section 1: Deliveries occur within 30 business days of signed purchase order.', 'utf8'),
        'text/plain'
      );
      assert.ok(up.status === 201 || up.status === 202);
      docIdA = up.data.document.id;
      await drainUntilJob(up.data.job.id);
    });

    it('proposes diff-based AI edit without mutating original v1', async () => {
      const stateBefore = await apiJson('GET', `/api/v1/editor/${docIdA}`, undefined, tokenA);
      assert.equal(stateBefore.status, 200);
      assert.equal(stateBefore.body.data.currentVersionNumber, 1);
      assert.equal(stateBefore.body.data.immutableBaseVersion.locked, true);
      assert.ok(stateBefore.body.data.immutableBaseVersion.contentText.includes('30 business days'));

      const proposeRes = await apiJson(
        'POST',
        `/api/v1/editor/${docIdA}/propose-edit`,
        {
          selectedText: 'Deliveries occur within 30 business days of signed purchase order.',
          action: 'clarity',
          instruction: 'Make wording concise for executive summary',
        },
        tokenA
      );
      assert.equal(proposeRes.status, 200);
      assert.equal(proposeRes.body.data.mutatedDocument, false);
      assert.ok(proposeRes.body.data.proposedText.length > 0);
      assert.ok(proposeRes.body.data.diffSummary.length > 0);

      // Confirm no revision was created yet and v1 text remained identical
      const stateAfterPropose = await apiJson('GET', `/api/v1/editor/${docIdA}`, undefined, tokenA);
      assert.equal(stateAfterPropose.body.data.revisions.length, 0);
      assert.equal(stateAfterPropose.body.data.currentVersionNumber, 1);
    });

    it('saves explicit revision as v2, supports restore & export, while v1 remains immutable', async () => {
      const saveRes = await apiJson(
        'POST',
        `/api/v1/editor/${docIdA}/revisions`,
        {
          title: 'Master Agreement (Executive Edit)',
          contentHtml: '<p>Revised Section 1: Deliveries occur within 15 business days.</p>',
          contentText: 'Revised Section 1: Deliveries occur within 15 business days.',
          aiChangeSummary: 'Shortened SLA delivery timeline to 15 days.',
        },
        tokenA
      );
      assert.equal(saveRes.status, 201);
      const rev2 = saveRes.body.data.revision;
      assert.equal(rev2.revisionNumber, 2);
      assert.equal(rev2.versionLabel, 'v2');

      // Check editor state now shows currentVersionNumber = 2 while v1 stays unchanged
      const state = await apiJson('GET', `/api/v1/editor/${docIdA}`, undefined, tokenA);
      assert.equal(state.status, 200);
      assert.equal(state.body.data.currentVersionNumber, 2);
      assert.ok(state.body.data.currentText.includes('15 business days'));
      assert.ok(state.body.data.immutableBaseVersion.contentText.includes('30 business days'));

      // Restore v1 into new derived revision v3
      const restoreRes = await apiJson('POST', `/api/v1/editor/${docIdA}/restore/v1`, undefined, tokenA);
      assert.equal(restoreRes.status, 201);
      assert.equal(restoreRes.body.data.revision.revisionNumber, 3);
      assert.ok(restoreRes.body.data.revision.contentText.includes('30 business days'));

      // Export revision as DOCX and MD
      const expDocx = await fetch(`${baseUrl}/api/v1/editor/${docIdA}/export?format=docx`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(expDocx.status, 200);
      assert.equal(
        expDocx.headers.get('content-type'),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );

      // Cross-tenant isolation: Guest B gets 403/404 on edit & export
      const crossGet = await apiJson('GET', `/api/v1/editor/${docIdA}`, undefined, tokenB);
      assert.ok(crossGet.status === 403 || crossGet.status === 404);

      const crossPropose = await apiJson(
        'POST',
        `/api/v1/editor/${docIdA}/propose-edit`,
        { selectedText: 'test', action: 'rewrite' },
        tokenB
      );
      assert.ok(crossPropose.status === 403 || crossPropose.status === 404);
    });
  });

  describe('3. Settings Persistence, Data Export & Guest Data Purge', () => {
    it('persists workspace settings and purges only caller guest data', async () => {
      const resA = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s7_set_a' });
      const tokenA = resA.body.data.token;
      const resB = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s7_set_b' });
      const tokenB = resB.body.data.token;

      // Upload 1 doc in A and 1 doc in B
      const upA = await uploadDirectFile(
        tokenA,
        'guestA_note.txt',
        Buffer.from('Guest A confidential document.', 'utf8'),
        'text/plain'
      );
      const upB = await uploadDirectFile(
        tokenB,
        'guestB_note.txt',
        Buffer.from('Guest B confidential document.', 'utf8'),
        'text/plain'
      );
      const docBId = upB.data.document.id;

      // GET settings defaults
      const getRes = await apiJson('GET', '/api/v1/settings', undefined, tokenA);
      assert.equal(getRes.status, 200);
      assert.equal(getRes.body.data.settings.auto_ocr_enabled, true);

      // PATCH settings
      const patchRes = await apiJson(
        'PATCH',
        '/api/v1/settings',
        {
          ui_language: 'ta',
          default_ai_language: 'ta',
          auto_ocr_enabled: false,
          ocr_languages: ['eng', 'tam', 'hin'],
          ai_privacy_mode: 'local_only',
          reduced_motion: true,
        },
        tokenA
      );
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.data.settings.ui_language, 'ta');
      assert.equal(patchRes.body.data.settings.auto_ocr_enabled, false);
      assert.equal(patchRes.body.data.settings.ai_privacy_mode, 'local_only');
      assert.equal(patchRes.body.data.settings.reduced_motion, true);

      // Export caller data
      const exportRes = await apiJson('POST', '/api/v1/settings/export-data', {}, tokenA);
      assert.equal(exportRes.status, 200);
      assert.equal(exportRes.body.data.documents.length, 1);
      assert.equal(exportRes.body.data.settings.ui_language, 'ta');

      // DELETE guest data for Guest A
      const delRes = await apiJson('DELETE', '/api/v1/settings/guest-data', undefined, tokenA);
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.data.deletedDocuments, 1);

      // Guest A should now have 0 documents
      const docsAfterA = await apiJson('GET', '/api/v1/documents', undefined, tokenA);
      assert.equal(docsAfterA.status, 200);
      assert.equal((docsAfterA.body.data.documents || docsAfterA.body.data).length, 0);

      // Guest B's document must remain intact!
      const docBCheck = await apiJson('GET', `/api/v1/documents/${docBId}`, undefined, tokenB);
      assert.equal(docBCheck.status, 200);
    });
  });
});
