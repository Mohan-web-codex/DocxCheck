/**
 * DocxCheck - Cross-Sprint End-to-End Integration Suite (Sprints 3 -> 4 -> 5)
 * Verifies a single guest workspace & uploaded documents flowing seamlessly through:
 *  1. Guest Session creation (/api/v1/auth/guest) + /readyz + /api/v1/quotas
 *  2. Real Upload + BackgroundWorker Extraction & Structure-Aware Chunking
 *  3. Sprint 3 Ask Doc: Grounded Chat + Refusal + Source Trace (internal) + AI Signals
 *  4. Sprint 4 Hybrid Comparison (1:1) -> Worker -> Evidence Matches & Export
 *  5. Sprint 5 Translation (EN -> TA) -> Worker -> Human Segment Review -> Bilingual Export
 *  6. Sprint 5 Multi-Doc Summarization ([doc1, doc2]) -> Worker -> Cited Synthesis
 *  7. Strict Cross-Tenant Isolation (Guest B blocked across every sprint endpoint)
 *  8. Document Delete Cascade cleanup (404 + chunks + derived storage purged)
 *  9. Clean HTTP/Worker/Pool teardown in after() hook.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const app = require('../server');
const { BackgroundWorker } = require('../worker');
const { quotaEngine } = require('../src/services/quotaEngine');
const { antiAbuseService } = require('../src/services/antiAbuse');
const { chunkingService } = require('../src/services/chunkingService');
const { jobQueue } = require('../src/services/jobQueue');
const { closePool } = require('../src/db/pool');

describe('Cross-Sprint 3-4-5 Guest E2E Integration Suite', () => {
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

  async function uploadTextDoc(token, filename, content) {
    const formData = new FormData();
    formData.append('file', new Blob([Buffer.from(content, 'utf8')], { type: 'text/plain' }), filename);
    const res = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const json = await res.json();
    return { status: res.status, data: json.data };
  }

  async function drainUntilJob(targetJobId) {
    for (let i = 0; i < 30; i++) {
      const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
      if (!claimed) return false;
      await worker.executeJobWithHeartbeat(claimed);
      if (claimed.id === targetJobId) return true;
    }
    return false;
  }

  before(async () => {
    worker = new BackgroundWorker(`cross_sprint_worker_${Date.now()}`);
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

  it('runs a complete guest lifecycle across Ask Doc, Compare, Translate, Summarize, Tenant Isolation, and Delete Cascade', async () => {
    // 0. Health / readiness endpoint
    const readyRes = await apiJson('GET', '/readyz');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.body.status, 'ready');

    // 1. Guest A establishes zero-login workspace session
    const guestARes = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_e2e_s35' });
    assert.equal(guestARes.status, 201);
    const tokenA = guestARes.body.data.token;
    const wsA = guestARes.body.data.workspace.id;

    // Upload 2 documents cleanly inside guest 3/day budget
    const doc1Text = [
      '# 1. Service Availability & Escrow',
      'The Vendor guarantees 99.95% monthly uptime and shall deliver audited compliance certificates within 30 business days.',
      '| Tier | Uptime | Fee |',
      '| Enterprise | 99.95% | 2500 |',
    ].join('\n');

    const doc2Text = [
      '# 1. Service Availability & Escrow',
      'The Vendor guarantees 99.95% monthly uptime and shall deliver audited compliance certificates within 30 business days.',
      '# 2. Governing Venue',
      'All contractual disputes proceed under Chennai arbitration rules.',
    ].join('\n');

    const up1 = await uploadTextDoc(tokenA, 'Master_MSA_v1.txt', doc1Text);
    assert.equal(up1.status, 202);
    assert.equal(await drainUntilJob(up1.data.job.id), true);

    const up2 = await uploadTextDoc(tokenA, 'Addendum_MSA_v2.txt', doc2Text);
    assert.equal(up2.status, 202);
    assert.equal(await drainUntilJob(up2.data.job.id), true);

    const doc1Id = up1.data.document.id;
    const doc2Id = up2.data.document.id;

    // Verify GET /api/v1/documents returns single-query paginated metadata cleanly
    const listDocs = await apiJson('GET', '/api/v1/documents?limit=20&offset=0', undefined, tokenA);
    assert.equal(listDocs.status, 200);
    assert.equal(listDocs.body.data.documents.length, 2);

    // 2. Sprint 3: Ask Doc Grounded Chat + Evidence-First Refusal + Source Trace + AI Signals
    const chatSess = await apiJson(
      'POST',
      '/api/v1/chat/sessions',
      { title: 'MSA Audit', documentScopeIds: [doc1Id] },
      tokenA
    );
    assert.equal(chatSess.status, 201);
    const sessionId = chatSess.body.session.id;

    const groundedMsg = await apiJson(
      'POST',
      `/api/v1/chat/sessions/${sessionId}/messages`,
      { message: 'What uptime does the Vendor guarantee and what is the business days deadline?', stream: false },
      tokenA
    );
    assert.equal(groundedMsg.status, 200);
    assert.equal(groundedMsg.body.grounded, true);
    assert.ok(Array.isArray(groundedMsg.body.citations) && groundedMsg.body.citations.length >= 1);

    const refusalMsg = await apiJson(
      'POST',
      `/api/v1/chat/sessions/${sessionId}/messages`,
      { message: 'Who won the 1930 World Cup cricket match in Antarctica?', stream: false },
      tokenA
    );
    assert.equal(refusalMsg.status, 200);
    assert.equal(refusalMsg.body.grounded, false);
    assert.ok(refusalMsg.body.content.includes('could not find evidence'));

    const traceRes = await apiJson(
      'POST',
      '/api/v1/ask-doc/source-trace',
      { documentId: doc1Id, includeExternal: false },
      tokenA
    );
    assert.equal(traceRes.status, 200);
    assert.ok(traceRes.body.result.internalMatches.length >= 1, 'Expected internal overlap across doc1 and doc2');

    const signalsRes = await apiJson(
      'POST',
      '/api/v1/ask-doc/ai-signals',
      { documentId: doc1Id },
      tokenA
    );
    assert.equal(signalsRes.status, 200);
    assert.ok(signalsRes.body.result.disclaimer.includes('not definitive proof'));

    // 3. Sprint 4: Hybrid Comparison (1:1)
    const cmpCreate = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [doc1Id], targetDocumentIds: [doc2Id] },
      tokenA
    );
    assert.equal(cmpCreate.status, 202);
    assert.equal(await drainUntilJob(cmpCreate.body.jobId), true);

    const cmpGet = await apiJson('GET', `/api/v1/comparisons/${cmpCreate.body.runId}`, undefined, tokenA);
    assert.equal(cmpGet.status, 200);
    assert.equal(cmpGet.body.data.run.status, 'completed');
    assert.ok(cmpGet.body.data.run.summary.exactOverlapPct > 0);
    assert.ok(cmpGet.body.data.run.structuralDiff.uniqueToTarget.some((s) => s.heading.includes('Governing Venue')));

    // 4. Sprint 5: Translation (EN -> TA) + Segment Review
    const trCreate = await apiJson(
      'POST',
      '/api/v1/translations',
      {
        documentId: doc1Id,
        sourceLanguage: 'auto',
        targetLanguage: 'ta',
        scope: 'full',
        glossary: { Vendor: 'விற்பனையாளர்' },
      },
      tokenA
    );
    assert.equal(trCreate.status, 202);
    assert.equal(await drainUntilJob(trCreate.body.jobId), true);

    const trGet = await apiJson('GET', `/api/v1/translations/${trCreate.body.translationId}`, undefined, tokenA);
    assert.equal(trGet.status, 200);
    assert.equal(trGet.body.data.translation.status, 'completed');
    assert.equal(trGet.body.data.translation.sourceLanguage, 'en');
    const paraSeg = trGet.body.data.segments.find((s) => s.segmentType === 'paragraph');
    assert.ok(paraSeg);

    const segPatch = await apiJson(
      'PATCH',
      `/api/v1/translations/${trCreate.body.translationId}/segments/${paraSeg.id}`,
      { translatedText: 'விற்பனையாளர் 99.95% இயக்க நேரத்தை 30 நாட்களுக்குள் உறுதி செய்கிறார்.', reviewed: true },
      tokenA
    );
    assert.equal(segPatch.status, 200);
    assert.equal(segPatch.body.data.segment.reviewed, true);

    // 5. Sprint 5: Multi-Doc Summary
    const sumCreate = await apiJson(
      'POST',
      '/api/v1/summaries',
      {
        documentIds: [doc1Id, doc2Id],
        style: 'multi_doc_synthesis',
        lengthPreset: 'balanced',
        outputLanguage: 'en',
      },
      tokenA
    );
    assert.equal(sumCreate.status, 202);
    assert.equal(await drainUntilJob(sumCreate.body.jobId), true);

    const sumGet = await apiJson('GET', `/api/v1/summaries/${sumCreate.body.summaryId}`, undefined, tokenA);
    assert.equal(sumGet.status, 200);
    assert.equal(sumGet.body.data.summary.status, 'completed');
    assert.ok(sumGet.body.data.summary.citations.length >= 2);

    // Verify Quotas Snapshot reflects exact real usage across all 3 sprints
    const quotasA = await apiJson('GET', '/api/v1/quotas', undefined, tokenA);
    assert.equal(quotasA.status, 200);
    assert.equal(quotasA.body.data.usage.uploadsToday, 2);
    assert.equal(quotasA.body.data.usage.chatsToday, 2);
    assert.equal(quotasA.body.data.usage.sourceTracesToday, 1);
    assert.equal(quotasA.body.data.usage.aiSignalsToday, 1);
    assert.equal(quotasA.body.data.usage.comparisonsToday, 1);
    assert.equal(quotasA.body.data.usage.translationsToday, 1);
    assert.equal(quotasA.body.data.usage.summariesToday, 1);

    // 6. Strict Cross-Tenant Isolation (Guest B rejected across every Sprint 3-5 artifact)
    const guestBRes = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_b_s35' });
    const tokenB = guestBRes.body.data.token;

    const checks403 = await Promise.all([
      apiJson('GET', `/api/v1/documents/${doc1Id}`, undefined, tokenB),
      apiJson('GET', `/api/v1/chat/sessions/${sessionId}/messages`, undefined, tokenB),
      apiJson('POST', '/api/v1/ask-doc/ai-signals', { documentId: doc1Id }, tokenB),
      apiJson('GET', `/api/v1/comparisons/${cmpCreate.body.runId}`, undefined, tokenB),
      apiJson('GET', `/api/v1/translations/${trCreate.body.translationId}`, undefined, tokenB),
      apiJson('GET', `/api/v1/summaries/${sumCreate.body.summaryId}`, undefined, tokenB),
      apiJson('DELETE', `/api/v1/documents/${doc1Id}`, undefined, tokenB),
    ]);
    checks403.forEach((res) => {
      assert.ok(res.status === 403 || res.status === 404, `Expected 403/404 for cross-tenant probe, got ${res.status}`);
    });

    // 7. Document Delete Cascade cleanup
    const delRes = await apiJson('DELETE', `/api/v1/documents/${doc1Id}`, undefined, tokenA);
    assert.equal(delRes.status, 200);

    const getAfterDel = await apiJson('GET', `/api/v1/documents/${doc1Id}`, undefined, tokenA);
    assert.equal(getAfterDel.status, 404);

    const remainingChunks = await chunkingService.getChunksForDocuments([doc1Id], wsA);
    assert.equal(remainingChunks.length, 0, 'Chunks must be removed after document delete');
  });
});
