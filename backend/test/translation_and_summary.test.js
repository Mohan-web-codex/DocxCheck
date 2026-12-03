/**
 * DocxCheck - Sprint 5 Translation & Summarization Verification Suite
 * Covers:
 *  1. Deterministic script language auto-detection (Tamil, Hindi, English).
 *  2. Structure-aware segmentation (heading, paragraph, table_row, list_item) & numeric mismatch flagging.
 *  3. End-to-end Translation lifecycle (POST -> Worker -> GET -> PATCH review -> bilingual HTML export)
 *     without modifying original immutable document text.
 *  4. End-to-end Multi-Doc Summarization lifecycle with verified citations and independent outputLanguage.
 *  5. Guest quotas (2nd translation -> 429 QUOTA_EXCEEDED; 3rd summary -> 429 QUOTA_EXCEEDED;
 *     >2 docs in guest summary -> 403 TIER_LIMIT_EXCEEDED with upgradePrompt).
 *  6. Strict cross-tenant isolation across translation & summary creation, reads, edits, and exports.
 *  7. Clean HTTP/Worker/Pool teardown in after() hook.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { BackgroundWorker } = require('../worker');
const { documentService } = require('../src/services/documentService');
const {
  detectLanguage,
  segmentDocumentPages,
  checkNumericPreservation,
  TRANSLATION_DISCLAIMER,
} = require('../src/services/translationService');
const { quotaEngine } = require('../src/services/quotaEngine');
const { antiAbuseService } = require('../src/services/antiAbuse');
const { jobQueue } = require('../src/services/jobQueue');
const { closePool } = require('../src/db/pool');

describe('Sprint 5 Translation & Summarization Suite', () => {
  let server;
  let baseUrl;
  let worker;
  const jwtSecret = process.env.JWT_SECRET;

  function makeToken(userId, workspaceId, isAnonymous = true) {
    return jwt.sign(
      {
        sub: userId,
        workspace_id: workspaceId,
        is_anonymous: isAnonymous,
        tier: isAnonymous ? 'guest' : 'registered_free',
        role: 'authenticated',
      },
      jwtSecret,
      { expiresIn: '1h' }
    );
  }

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

  async function createDoc(workspaceId, userId, title, pages, language = 'en') {
    const doc = await documentService.createDocument(workspaceId, userId, { title, fileType: 'txt' });
    const ver = await documentService.createDocumentVersion(doc.id, workspaceId, {
      storagePath: `quarantine/${workspaceId}/${doc.id}/${title}`,
      fileSizeBytes: 512,
      detectedLanguage: language,
    });
    const fullText = pages.map((p) => p.rawText).join('\n\n');
    await documentService.saveExtractedPages(ver.id, pages, fullText);
    return { doc, ver, originalFullText: fullText };
  }

  async function drainWorkerToJob(targetJobId) {
    worker = new BackgroundWorker(`s5_worker_${crypto.randomUUID().slice(0, 6)}`);
    for (let i = 0; i < 25; i++) {
      const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
      if (!claimed) return false;
      await worker.executeJobWithHeartbeat(claimed);
      if (claimed.id === targetJobId) return true;
    }
    return false;
  }

  before(async () => {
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
    antiAbuseService.reset?.();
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

  it('1. auto-detects Tamil, Hindi, and English scripts accurately', () => {
    assert.equal(detectLanguage('ஒப்பந்த விதிமுறைகள் மற்றும் கட்டண அட்டவணை 30 நாட்களுக்குள் செலுத்தப்பட வேண்டும்.'), 'ta');
    assert.equal(detectLanguage('अनुबंध की शर्तें और भुगतान अनुसूची 30 दिनों के भीतर लागू होंगी।'), 'hi');
    assert.equal(detectLanguage('The service provider shall maintain 99.9% uptime across all production clusters.'), 'en');
  });

  it('2. preserves headings, paragraphs, table rows, and list items while flagging numeric mismatches', () => {
    const pages = [
      {
        pageNumber: 1,
        rawText: [
          '# 1. Fee Schedule',
          'Annual subscription charges apply immediately.',
          '- Minimum commitment: 12 months',
          '| Plan | Price |',
          '| Pro | 250 |',
        ].join('\n'),
      },
      {
        pageNumber: 2,
        rawText: '# 2. Termination\nNotice requires 30 days.',
      },
    ];

    const fullSegs = segmentDocumentPages(pages, { scope: 'full' });
    assert.equal(fullSegs[0].segmentType, 'heading');
    assert.equal(fullSegs[1].segmentType, 'paragraph');
    assert.equal(fullSegs[2].segmentType, 'list_item');
    assert.equal(fullSegs[3].segmentType, 'table_row');
    assert.equal(fullSegs[4].segmentType, 'table_row');
    assert.equal(fullSegs.filter((s) => s.pageNumber === 2).length, 2);

    const page1Only = segmentDocumentPages(pages, { scope: 'pages', scopeSpec: { pages: [1] } });
    assert.equal(page1Only.every((s) => s.pageNumber === 1), true);

    const sectionOnly = segmentDocumentPages(pages, { scope: 'section', scopeSpec: { sectionHeading: 'Termination' } });
    assert.equal(sectionOnly.length, 2);
    assert.ok(sectionOnly[1].sourceText.includes('30 days'));

    const numOk = checkNumericPreservation('Pay $1,250.50 by 2026-12-31 (15%).', 'Payer 1250.50 EUR avant 2026-12-31 (15%).');
    assert.equal(numOk.preserved, true);
    assert.deepEqual(numOk.flags, []);

    const numBad = checkNumericPreservation('Pay 1250 by 2026-12-31.', 'Pay soon.');
    assert.equal(numBad.preserved, false);
    assert.ok(numBad.flags.includes('numeric_mismatch'));
  });

  it('3. executes E2E translation worker run, segment review edit, and bilingual export while keeping original immutable', async () => {
    const wsId = `ws_tr_${crypto.randomUUID()}`;
    const userId = `u_tr_${crypto.randomUUID()}`;
    const token = makeToken(userId, wsId, false);

    const docInfo = await createDoc(wsId, userId, 'Contract_TA_Src.txt', [
      {
        pageNumber: 1,
        rawText: '# 1. Service Agreement\nThe Vendor shall pay 500 USD before 2026-12-01.\n| Item | Qty |\n| License | 10 |',
      },
    ]);

    const createRes = await apiJson(
      'POST',
      '/api/v1/translations',
      {
        documentId: docInfo.doc.id,
        sourceLanguage: 'auto',
        targetLanguage: 'ta',
        scope: 'full',
        glossary: { Vendor: 'விற்பனையாளர்' },
      },
      token
    );
    assert.equal(createRes.status, 202);
    const { translationId, jobId } = createRes.body;
    assert.ok(translationId);
    assert.ok(jobId);

    const drained = await drainWorkerToJob(jobId);
    assert.equal(drained, true, 'Worker should claim and execute document_translate job');

    const getRes = await apiJson('GET', `/api/v1/translations/${translationId}`, undefined, token);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.translation.status, 'completed');
    assert.equal(getRes.body.data.translation.sourceLanguage, 'en');
    assert.equal(getRes.body.data.translation.targetLanguage, 'ta');
    assert.equal(getRes.body.data.translation.qualitySummary.originalImmutable, true);
    assert.ok(getRes.body.data.segments.length >= 3);

    const segToEdit = getRes.body.data.segments.find((s) => s.segmentType === 'paragraph');
    assert.ok(segToEdit);
    assert.ok(segToEdit.translatedText.includes('விற்பனையாளர்'), 'Glossary rule should apply in translation');

    // PATCH segment review
    const patchRes = await apiJson(
      'PATCH',
      `/api/v1/translations/${translationId}/segments/${segToEdit.id}`,
      { translatedText: 'விற்பனையாளர் 2026-12-01 க்கு முன் 500 USD செலுத்த வேண்டும்.', reviewed: true },
      token
    );
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.segment.reviewed, true);
    assert.deepEqual(patchRes.body.data.segment.flags, []);

    // Bilingual HTML export
    const htmlRes = await fetch(`${baseUrl}/api/v1/translations/${translationId}/export?format=bilingual-html`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes(TRANSLATION_DISCLAIMER));
    assert.ok(htmlText.includes('விற்பனையாளர்'));

    // Original immutable document text untouched
    const origAfter = await documentService.getDocument(docInfo.doc.id, wsId);
    assert.equal(origAfter.currentVersion.fullText, docInfo.originalFullText);
  });

  it('4. executes E2E multi-document summarization worker run with verified citations and independent outputLanguage', async () => {
    const wsId = `ws_sum_${crypto.randomUUID()}`;
    const userId = `u_sum_${crypto.randomUUID()}`;
    const token = makeToken(userId, wsId, false);

    const d1 = await createDoc(wsId, userId, 'SLA_Policy.txt', [
      { pageNumber: 1, rawText: 'Cloud systems must maintain 99.95% uptime and respond to P1 incidents within 15 minutes.' },
    ]);
    const d2 = await createDoc(wsId, userId, 'Audit_Addendum.txt', [
      { pageNumber: 2, rawText: 'Quarterly risk reviews are required before 2026-06-30; violations carry penalty liability.' },
    ]);

    const createRes = await apiJson(
      'POST',
      '/api/v1/summaries',
      {
        documentIds: [d1.doc.id, d2.doc.id],
        style: 'multi_doc_synthesis',
        lengthPreset: 'balanced',
        outputLanguage: 'hi',
      },
      token
    );
    assert.equal(createRes.status, 202);
    const { summaryId, jobId } = createRes.body;

    const drained = await drainWorkerToJob(jobId);
    assert.equal(drained, true, 'Worker should claim and execute document_summarize job');

    const getRes = await apiJson('GET', `/api/v1/summaries/${summaryId}`, undefined, token);
    assert.equal(getRes.status, 200);
    const { summary, job } = getRes.body.data;
    assert.equal(summary.status, 'completed');
    assert.equal(job.status, 'succeeded');
    assert.equal(summary.outputLanguage, 'hi');
    assert.ok(summary.summaryPayload.overview.includes('Hindi'));
    assert.ok(summary.summaryPayload.keyFindings.length >= 2);
    assert.ok(summary.citations.length >= 2);
    assert.ok(summary.citations.every((c) => c.documentId === d1.doc.id || c.documentId === d2.doc.id));

    const mdRes = await fetch(`${baseUrl}/api/v1/summaries/${summaryId}/export?format=md`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(mdRes.status, 200);
    const mdText = await mdRes.text();
    assert.ok(mdText.includes('# DocxCheck Structured Summary'));
    assert.ok(mdText.includes('SLA_Policy.txt'));
  });

  it('5. enforces guest quotas (2nd translation -> 429, 3rd summary -> 429, >2 summary docs -> 403)', async () => {
    const wsId = `ws_g_quota_${crypto.randomUUID()}`;
    const userId = `u_g_quota_${crypto.randomUUID()}`;
    const guestToken = makeToken(userId, wsId, true);

    const g1 = await createDoc(wsId, userId, 'G1.txt', [{ pageNumber: 1, rawText: 'Alpha text for guest tests.' }]);
    const g2 = await createDoc(wsId, userId, 'G2.txt', [{ pageNumber: 1, rawText: 'Beta text for guest tests.' }]);
    const g3 = await createDoc(wsId, userId, 'G3.txt', [{ pageNumber: 1, rawText: 'Gamma text for guest tests.' }]);

    // 1st guest translation -> 202
    const t1 = await apiJson(
      'POST',
      '/api/v1/translations',
      { documentId: g1.doc.id, targetLanguage: 'ta' },
      guestToken
    );
    assert.equal(t1.status, 202);

    // 2nd guest translation -> 429 QUOTA_EXCEEDED
    const t2 = await apiJson(
      'POST',
      '/api/v1/translations',
      { documentId: g1.doc.id, targetLanguage: 'hi' },
      guestToken
    );
    assert.equal(t2.status, 429);
    assert.equal(t2.body.error.code, 'QUOTA_EXCEEDED');
    assert.equal(t2.body.error.upgradePrompt, true);

    // >2 docs in guest summary -> 403 TIER_LIMIT_EXCEEDED
    const sOver = await apiJson(
      'POST',
      '/api/v1/summaries',
      { documentIds: [g1.doc.id, g2.doc.id, g3.doc.id], style: 'multi_doc_synthesis' },
      guestToken
    );
    assert.equal(sOver.status, 403);
    assert.equal(sOver.body.error.code, 'TIER_LIMIT_EXCEEDED');
    assert.equal(sOver.body.error.upgradePrompt, true);

    // 1st & 2nd guest summaries -> 202; 3rd -> 429 QUOTA_EXCEEDED
    const s1 = await apiJson('POST', '/api/v1/summaries', { documentIds: [g1.doc.id] }, guestToken);
    assert.equal(s1.status, 202);
    const s2 = await apiJson('POST', '/api/v1/summaries', { documentIds: [g1.doc.id, g2.doc.id] }, guestToken);
    assert.equal(s2.status, 202);
    const s3 = await apiJson('POST', '/api/v1/summaries', { documentIds: [g1.doc.id] }, guestToken);
    assert.equal(s3.status, 429);
    assert.equal(s3.body.error.code, 'QUOTA_EXCEEDED');
    assert.equal(s3.body.error.upgradePrompt, true);
  });

  it('6. enforces strict cross-tenant isolation across translation and summary endpoints', async () => {
    const wsA = `ws_t_a_${crypto.randomUUID()}`;
    const uA = `u_t_a_${crypto.randomUUID()}`;
    const tokenA = makeToken(uA, wsA, true);

    const wsB = `ws_t_b_${crypto.randomUUID()}`;
    const uB = `u_t_b_${crypto.randomUUID()}`;
    const tokenB = makeToken(uB, wsB, true);

    const aDoc = await createDoc(wsA, uA, 'Private_A.txt', [{ pageNumber: 1, rawText: 'Secret executive roadmap 2026.' }]);

    // Guest A creates translation and summary
    const aTr = await apiJson('POST', '/api/v1/translations', { documentId: aDoc.doc.id, targetLanguage: 'ta' }, tokenA);
    assert.equal(aTr.status, 202);
    await drainWorkerToJob(aTr.body.jobId);

    const aSum = await apiJson('POST', '/api/v1/summaries', { documentIds: [aDoc.doc.id] }, tokenA);
    assert.equal(aSum.status, 202);

    // Guest B cannot create jobs on Guest A's document
    const crossTrCreate = await apiJson('POST', '/api/v1/translations', { documentId: aDoc.doc.id, targetLanguage: 'ta' }, tokenB);
    assert.ok(crossTrCreate.status === 403 || crossTrCreate.status === 404);

    const crossSumCreate = await apiJson('POST', '/api/v1/summaries', { documentIds: [aDoc.doc.id] }, tokenB);
    assert.ok(crossSumCreate.status === 403 || crossSumCreate.status === 404);

    // Guest B cannot read, edit, or export Guest A's translation job
    const crossTrGet = await apiJson('GET', `/api/v1/translations/${aTr.body.translationId}`, undefined, tokenB);
    assert.equal(crossTrGet.status, 403);

    const aDetails = await apiJson('GET', `/api/v1/translations/${aTr.body.translationId}`, undefined, tokenA);
    const segId = aDetails.body.data.segments[0].id;
    const crossTrPatch = await apiJson(
      'PATCH',
      `/api/v1/translations/${aTr.body.translationId}/segments/${segId}`,
      { translatedText: 'Tampered text', reviewed: true },
      tokenB
    );
    assert.equal(crossTrPatch.status, 403);

    const crossTrExp = await apiJson('GET', `/api/v1/translations/${aTr.body.translationId}/export?format=md`, undefined, tokenB);
    assert.equal(crossTrExp.status, 403);

    // Guest B cannot read or export Guest A's summary run
    const crossSumGet = await apiJson('GET', `/api/v1/summaries/${aSum.body.summaryId}`, undefined, tokenB);
    assert.equal(crossSumGet.status, 403);

    const crossSumExp = await apiJson('GET', `/api/v1/summaries/${aSum.body.summaryId}/export?format=json`, undefined, tokenB);
    assert.equal(crossSumExp.status, 403);
  });
});
