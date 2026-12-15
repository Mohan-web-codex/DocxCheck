/**
 * DocxCheck - Session Expiry Recovery & Full Pipeline E2E Verification
 * Verifies:
 *  1. Guest session bootstrap issues a 7-day JWT and returns { success: true, data: { token, user, workspace } }.
 *  2. Expired JWT returns 401 TOKEN_EXPIRED and re-bootstrapping recovers transparently.
 *  3. Full pipeline: upload-direct -> worker ingestion/chunking -> Ask Doc -> Compare -> Summarize -> Translate -> Excel -> Converter.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { BackgroundWorker } = require('../worker/index');

const { jobQueue } = require('../src/services/jobQueue');

let server;
let baseUrl;
let worker;

async function apiJson(method, path, body = null, token = null) {
  const headers = { Accept: 'application/json' };
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

async function drainWorker() {
  for (let i = 0; i < 40; i++) {
    const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
    if (!claimed) break;
    await worker.executeJobWithHeartbeat(claimed);
  }
}

describe('Session Recovery & Full E2E Pipeline Suite', () => {
  before(async () => {
    worker = new BackgroundWorker({ pollIntervalMs: 100 });
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (worker) await worker.stop();
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('recovers from expired token and executes full Upload -> Ask Doc -> Compare -> Summarize -> Translate -> Excel -> Converter pipeline', async () => {
    // 1. Simulate expired token -> 401 TOKEN_EXPIRED
    const expiredToken = jwt.sign(
      { sub: 'expired-user', workspace_id: 'ws_expired', is_anonymous: true, role: 'authenticated' },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );
    const expiredRes = await apiJson('GET', '/api/v1/documents', null, expiredToken);
    assert.equal(expiredRes.status, 401);
    assert.equal(expiredRes.body.error.code, 'TOKEN_EXPIRED');

    // 2. Transparent guest bootstrap (7d JWT)
    const guestRes = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'e2e_inst_1' });
    assert.equal(guestRes.status, 201);
    assert.equal(guestRes.body.success, true);
    const { token, user, workspace } = guestRes.body.data;
    assert.ok(token && user?.id && workspace?.id);

    const decoded = jwt.decode(token);
    const ttlSeconds = decoded.exp - decoded.iat;
    assert.ok(ttlSeconds >= 6 * 24 * 60 * 60, `Expected ~7d JWT TTL, got ${ttlSeconds}s`);

    // 3. Direct upload two text documents + one CSV for Excel
    const uploadText = async (name, content) => {
      const form = new FormData();
      form.append('file', new Blob([Buffer.from(content, 'utf8')], { type: 'text/plain' }), name);
      const res = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const body = await res.json();
      assert.ok(res.status === 201 || res.status === 202, `Upload ${name} failed: ${res.status}`);
      return body.data.document.id;
    };

    const doc1Id = await uploadText('Policy_A.txt', '# Payment Terms\nInvoices must be settled within 30 days. Compliance audit due Q4.');
    const doc2Id = await uploadText('Policy_B.txt', '# Payment Terms\nInvoices must be settled within 45 days. Compliance audit due Q4.');

    const csvForm = new FormData();
    csvForm.append('file', new Blob([Buffer.from('Region,Revenue\nNorth,1200\nSouth,95000\nEast,1300\nWest,1250\n', 'utf8')], { type: 'text/csv' }), 'metrics.csv');
    const csvRes = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: csvForm,
    });
    assert.ok(csvRes.status === 201 || csvRes.status === 202);
    const csvDocId = (await csvRes.json()).data.document.id;

    await drainWorker();

    // 4. Grounded Ask Doc Q&A
    const sessRes = await apiJson('POST', '/api/v1/chat/sessions', { documentScopeIds: [doc1Id] }, token);
    assert.equal(sessRes.status, 201);
    const chatRes = await apiJson(
      'POST',
      `/api/v1/chat/sessions/${sessRes.body.session.id}/messages`,
      { message: 'When must invoices be settled for the compliance audit?', stream: false },
      token
    );
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.body.grounded, true);

    // 5. Compare
    const cmpRes = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [doc1Id], targetDocumentIds: [doc2Id] },
      token
    );
    assert.equal(cmpRes.status, 202);
    await drainWorker();
    const cmpGet = await apiJson('GET', `/api/v1/comparisons/${cmpRes.body.runId}`, null, token);
    assert.equal(cmpGet.status, 200);
    assert.equal(cmpGet.body.data.run.status, 'completed');

    // 6. Summarize & Translate
    const sumRes = await apiJson('POST', '/api/v1/summaries', { documentIds: [doc1Id, doc2Id] }, token);
    assert.equal(sumRes.status, 202);
    const trRes = await apiJson('POST', '/api/v1/translations', { documentId: doc1Id, targetLanguage: 'ta' }, token);
    assert.equal(trRes.status, 202);
    await drainWorker();

    const sumGet = await apiJson('GET', `/api/v1/summaries/${sumRes.body.summaryId}`, null, token);
    assert.equal(sumGet.body.data.summary.status, 'completed');
    const trGet = await apiJson('GET', `/api/v1/translations/${trRes.body.translationId}`, null, token);
    assert.equal(trGet.body.data.translation.status, 'completed');

    // 7. Excel Intelligence & File Converter (100% pure-JS)
    const xlRes = await apiJson('POST', '/api/v1/spreadsheet-analyses', { documentId: csvDocId }, token);
    assert.equal(xlRes.status, 202);
    const convRes = await apiJson('POST', '/api/v1/conversions', { sourceDocumentId: doc1Id, targetFormat: 'pdf' }, token);
    assert.equal(convRes.status, 202);
    await drainWorker();

    const xlGet = await apiJson('GET', `/api/v1/spreadsheet-analyses/${xlRes.body.data.analysis.id}`, null, token);
    assert.equal(xlGet.status, 200);
    assert.equal(xlGet.body.data.analysis.status, 'completed');
    assert.equal(xlGet.body.data.analysis.aiExplanation, null);
  });
});
