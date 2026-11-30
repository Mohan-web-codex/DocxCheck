/**
 * DocxCheck - Sprint 4 Hybrid Comparison Engine Verification & Security Suite
 * Covers:
 *  1. Identical passages detected as 'exact' with accurate doc/page/section citations.
 *  2. Lightly edited passages detected as 'near_exact' and conceptually related
 *     passages detected as 'semantic', without falsely matching unrelated documents.
 *  3. Structural diff detects missing and unique headings across versions + contradiction review flags.
 *  4. Guest tier enforces 2-doc ceiling (403 TIER_LIMIT_EXCEEDED on M:N/1:N with upgradePrompt)
 *     and 2/day comparison quota (3rd run -> 429 QUOTA_EXCEEDED); registered allows M:N.
 *  5. Strict fail-closed tenant isolation across comparison creation, read, matches, and export.
 *  6. End-to-end worker lifecycle: POST /api/v1/comparisons -> worker executes -> GET run/matches/export.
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
const { comparisonService, CONTRADICTION_DISCLAIMER } = require('../src/services/comparisonService');
const { chunkingService } = require('../src/services/chunkingService');
const { quotaEngine } = require('../src/services/quotaEngine');
const { antiAbuseService } = require('../src/services/antiAbuse');
const { jobQueue } = require('../src/services/jobQueue');
const { closePool } = require('../src/db/pool');

describe('Sprint 4 Hybrid Comparison Engine Suite', () => {
  let server;
  let baseUrl;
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

  async function createDocWithPages(workspaceId, userId, title, pages, language = 'en') {
    const doc = await documentService.createDocument(workspaceId, userId, { title, fileType: 'txt' });
    const ver = await documentService.createDocumentVersion(doc.id, workspaceId, {
      storagePath: `quarantine/${workspaceId}/${doc.id}/${title}`,
      fileSizeBytes: 512,
      detectedLanguage: language,
    });
    const fullText = pages.map((p) => p.rawText).join('\n\n');
    await documentService.saveExtractedPages(ver.id, pages, fullText);
    return { doc, ver };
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
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  it('1. detects identical verbatim passages as exact with accurate document and page citations', async () => {
    const wsId = `ws_cmp_exact_${crypto.randomUUID()}`;
    const userId = `u_${crypto.randomUUID()}`;

    const verbatim =
      'The administrative agent shall maintain a register for the recordation of names and addresses of lenders and commitments of each lender.';

    const src = await createDocWithPages(wsId, userId, 'Credit_Agreement_Source.txt', [
      { pageNumber: 1, rawText: '# 1. Definitions\nStandard introductory recitals covering workspace compliance.' },
      { pageNumber: 2, rawText: `# 2.1 Administrative Register\n${verbatim}` },
    ]);
    const tgt = await createDocWithPages(wsId, userId, 'Credit_Agreement_Target.txt', [
      { pageNumber: 3, rawText: `# 4.2 Register of Lenders\n${verbatim}` },
    ]);

    const run = await comparisonService.createRun(wsId, {
      mode: 'one_to_one',
      sourceVersionIds: [src.ver.id],
      targetVersionIds: [tgt.ver.id],
    });
    const completed = await comparisonService.executeComparisonRun(run.id, wsId);
    assert.equal(completed.status, 'completed');
    assert.ok(completed.summary.exactOverlapPct > 0);
    assert.ok(completed.summary.matchCounts.exact >= 1);
    assert.ok(completed.summary.methodologyDisclaimer.includes('not constitute proof of plagiarism'));

    const { matches } = await comparisonService.getRunMatches(run.id, wsId, { matchType: 'exact' });
    assert.ok(matches.length >= 1);
    const exactMatch = matches[0];
    assert.equal(exactMatch.matchType, 'exact');
    assert.equal(exactMatch.sourceDocumentId, src.doc.id);
    assert.equal(exactMatch.sourcePage, 2);
    assert.equal(exactMatch.sourceSection, '# 2.1 Administrative Register');
    assert.equal(exactMatch.targetDocumentId, tgt.doc.id);
    assert.equal(exactMatch.targetPage, 3);
    assert.equal(exactMatch.targetSection, '# 4.2 Register of Lenders');
    assert.equal(exactMatch.exactScore, 1);
  });

  it('2. detects lightly edited passages as near_exact, related prose as semantic, and unrelated docs with 0 false matches', async () => {
    const wsId = `ws_cmp_sem_${crypto.randomUUID()}`;
    const userId = `u_${crypto.randomUUID()}`;

    const nearSrc = await createDocWithPages(wsId, userId, 'Near_Source.txt', [
      {
        pageNumber: 1,
        rawText:
          'The supplier must deliver audited financial statements and quarterly compliance certificates within forty five days after fiscal quarter closure.',
      },
    ]);
    const nearTgt = await createDocWithPages(wsId, userId, 'Near_Target.txt', [
      {
        pageNumber: 1,
        rawText:
          'The supplier shall submit audited financial statements plus quarterly compliance reports within forty five days following fiscal quarter closure.',
      },
    ]);

    const nearRun = await comparisonService.createRun(wsId, {
      mode: 'one_to_one',
      sourceVersionIds: [nearSrc.ver.id],
      targetVersionIds: [nearTgt.ver.id],
    });
    await comparisonService.executeComparisonRun(nearRun.id, wsId);
    const { matches: nearMatches } = await comparisonService.getRunMatches(nearRun.id, wsId);
    assert.ok(nearMatches.some((m) => m.matchType === 'near_exact'), 'Expected near_exact match for lightly edited prose');

    // Semantic paraphrase with divergent obligations/synonyms
    const semSrc = await createDocWithPages(wsId, userId, 'Sem_Source.txt', [
      {
        pageNumber: 1,
        rawText:
          'Healthcare systems storing patient records must enforce strong encryption controls and audit logging for security incidents.',
      },
    ]);
    const semTgt = await createDocWithPages(wsId, userId, 'Sem_Target.txt', [
      {
        pageNumber: 1,
        rawText:
          'Clinical data platforms managing customer medical information require cryptographic safeguards, audit trails, and breach reporting.',
      },
    ]);

    const semRun = await comparisonService.createRun(wsId, {
      mode: 'one_to_one',
      sourceVersionIds: [semSrc.ver.id],
      targetVersionIds: [semTgt.ver.id],
    });
    await comparisonService.executeComparisonRun(semRun.id, wsId);
    const { matches: semMatches } = await comparisonService.getRunMatches(semRun.id, wsId);
    assert.ok(
      semMatches.some((m) => m.matchType === 'semantic' || m.matchType === 'near_exact'),
      'Expected semantic match on conceptually aligned passages'
    );

    // Completely unrelated control documents must produce zero matches
    const unrelA = await createDocWithPages(wsId, userId, 'Astrophysics.txt', [
      {
        pageNumber: 1,
        rawText: 'Gravitational lensing around galactic clusters bends photon trajectories through curved spacetime.',
      },
    ]);
    const unrelB = await createDocWithPages(wsId, userId, 'Bakery.txt', [
      {
        pageNumber: 1,
        rawText: 'Butter croissants require cold laminated dough folded into thin alternating layers before oven proofing.',
      },
    ]);
    const unrelRun = await comparisonService.createRun(wsId, {
      mode: 'one_to_one',
      sourceVersionIds: [unrelA.ver.id],
      targetVersionIds: [unrelB.ver.id],
    });
    const completedUnrel = await comparisonService.executeComparisonRun(unrelRun.id, wsId);
    assert.equal(completedUnrel.summary.matchCounts.total, 0);
    assert.equal(completedUnrel.summary.exactOverlapPct, 0);
  });

  it('3. structural diff identifies missing/unique headings and flags numeric/obligation divergences for human review', async () => {
    const wsId = `ws_cmp_struct_${crypto.randomUUID()}`;
    const userId = `u_${crypto.randomUUID()}`;

    const v1 = await createDocWithPages(wsId, userId, 'Policy_v1.txt', [
      {
        pageNumber: 1,
        rawText: [
          '# 1. Scope',
          'Applies to all internal contractors across regional offices.',
          '',
          '# 2. Payment Terms',
          'Invoices must be settled within 30 calendar days of receipt.',
          '',
          '# 3. Legacy Escrow',
          'Hold 10 percent reserve in escrow account pending final acceptance.',
        ].join('\n'),
      },
    ]);

    const v2 = await createDocWithPages(wsId, userId, 'Policy_v2.txt', [
      {
        pageNumber: 1,
        rawText: [
          '# 1. Scope',
          'Applies to all internal contractors across regional offices.',
          '',
          '# 2. Payment Terms',
          'Invoices may be settled within 60 calendar days of receipt.',
          '',
          '# 4. Arbitration Clause',
          'All disputes under this revision proceed to binding arbitration in Geneva.',
        ].join('\n'),
      },
    ]);

    const run = await comparisonService.createRun(wsId, {
      mode: 'version_diff',
      sourceVersionIds: [v1.ver.id],
      targetVersionIds: [v2.ver.id],
    });
    const completed = await comparisonService.executeComparisonRun(run.id, wsId);

    assert.equal(completed.status, 'completed');
    assert.ok(completed.structuralDiff.missingInTarget.some((s) => s.heading.includes('Legacy Escrow')));
    assert.ok(completed.structuralDiff.uniqueToTarget.some((s) => s.heading.includes('Arbitration Clause')));
    assert.ok(completed.summary.missingSectionsCount >= 1);
    assert.ok(completed.contradictions.length >= 1, 'Expected numeric/obligation divergence flag (30 vs 60 days)');
    assert.equal(completed.contradictions[0].disclaimer, CONTRADICTION_DISCLAIMER);
  });

  it('4. enforces guest 2-doc ceiling (403 TIER_LIMIT_EXCEEDED) and 2/day quota (429 QUOTA_EXCEEDED) while registered allows M:N', async () => {
    const wsGuest = `ws_guest_limit_${crypto.randomUUID()}`;
    const userGuest = `u_guest_${crypto.randomUUID()}`;
    const guestToken = makeToken(userGuest, wsGuest, true);

    const gDoc1 = await createDocWithPages(wsGuest, userGuest, 'G1.txt', [{ pageNumber: 1, rawText: 'Alpha beta gamma delta epsilon zeta.' }]);
    const gDoc2 = await createDocWithPages(wsGuest, userGuest, 'G2.txt', [{ pageNumber: 1, rawText: 'Alpha beta gamma delta epsilon zeta.' }]);
    const gDoc3 = await createDocWithPages(wsGuest, userGuest, 'G3.txt', [{ pageNumber: 1, rawText: 'Theta iota kappa lambda mu nu.' }]);

    // Guest requesting many_to_many / 3 docs -> 403 TIER_LIMIT_EXCEEDED with upgradePrompt: true
    const mnRes = await apiJson(
      'POST',
      '/api/v1/comparisons',
      {
        mode: 'many_to_many',
        sourceDocumentIds: [gDoc1.doc.id],
        targetDocumentIds: [gDoc2.doc.id, gDoc3.doc.id],
      },
      guestToken
    );
    assert.equal(mnRes.status, 403);
    assert.equal(mnRes.body.error.code, 'TIER_LIMIT_EXCEEDED');
    assert.equal(mnRes.body.error.upgradePrompt, true);

    // Run 1 & Run 2 succeed (HTTP 202)
    const run1 = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [gDoc1.doc.id], targetDocumentIds: [gDoc2.doc.id] },
      guestToken
    );
    assert.equal(run1.status, 202);

    const run2 = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'version_diff', sourceDocumentIds: [gDoc1.doc.id], targetDocumentIds: [gDoc2.doc.id] },
      guestToken
    );
    assert.equal(run2.status, 202);

    // Run 3 exceeds 2/day guest quota -> 429 QUOTA_EXCEEDED
    const run3 = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [gDoc1.doc.id], targetDocumentIds: [gDoc2.doc.id] },
      guestToken
    );
    assert.equal(run3.status, 429);
    assert.equal(run3.body.error.code, 'QUOTA_EXCEEDED');
    assert.equal(run3.body.error.resource, 'comparisons');
    assert.equal(run3.body.error.upgradePrompt, true);

    // Registered user CAN queue M:N across 3+ docs
    const wsReg = `ws_reg_${crypto.randomUUID()}`;
    const userReg = `u_reg_${crypto.randomUUID()}`;
    const regToken = makeToken(userReg, wsReg, false);
    const r1 = await createDocWithPages(wsReg, userReg, 'R1.txt', [{ pageNumber: 1, rawText: 'Contract covenant omega.' }]);
    const r2 = await createDocWithPages(wsReg, userReg, 'R2.txt', [{ pageNumber: 1, rawText: 'Contract covenant omega.' }]);
    const r3 = await createDocWithPages(wsReg, userReg, 'R3.txt', [{ pageNumber: 1, rawText: 'Another corporate bylaw.' }]);

    const regMn = await apiJson(
      'POST',
      '/api/v1/comparisons',
      {
        mode: 'many_to_many',
        sourceDocumentIds: [r1.doc.id],
        targetDocumentIds: [r2.doc.id, r3.doc.id],
      },
      regToken
    );
    assert.equal(regMn.status, 202);
    assert.equal(regMn.body.data.mode, 'many_to_many');
  });

  it('5. strictly enforces workspace tenant isolation across run creation, read, matches, and export', async () => {
    const wsA = `ws_tenant_a_${crypto.randomUUID()}`;
    const uA = `u_a_${crypto.randomUUID()}`;
    const tokenA = makeToken(uA, wsA, true);

    const wsB = `ws_tenant_b_${crypto.randomUUID()}`;
    const uB = `u_b_${crypto.randomUUID()}`;
    const tokenB = makeToken(uB, wsB, true);

    const a1 = await createDocWithPages(wsA, uA, 'Secret_A1.txt', [{ pageNumber: 1, rawText: 'Confidential merger clause one.' }]);
    const a2 = await createDocWithPages(wsA, uA, 'Secret_A2.txt', [{ pageNumber: 1, rawText: 'Confidential merger clause one.' }]);
    const b1 = await createDocWithPages(wsB, uB, 'B1.txt', [{ pageNumber: 1, rawText: 'Public announcement text.' }]);

    // Guest B cannot compare Guest A's document
    const crossCreate = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [b1.doc.id], targetDocumentIds: [a1.doc.id] },
      tokenB
    );
    assert.ok(crossCreate.status === 403 || crossCreate.status === 404);

    // Guest A creates valid comparison
    const ownCreate = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [a1.doc.id], targetDocumentIds: [a2.doc.id] },
      tokenA
    );
    assert.equal(ownCreate.status, 202);
    const runId = ownCreate.body.runId;

    // Guest B cannot read, list matches, or export Guest A's run
    const crossGet = await apiJson('GET', `/api/v1/comparisons/${runId}`, undefined, tokenB);
    assert.equal(crossGet.status, 403);
    assert.equal(crossGet.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

    const crossMatches = await apiJson('GET', `/api/v1/comparisons/${runId}/matches`, undefined, tokenB);
    assert.equal(crossMatches.status, 403);

    const crossExport = await apiJson('GET', `/api/v1/comparisons/${runId}/export?format=md`, undefined, tokenB);
    assert.equal(crossExport.status, 403);

    // Guest B listing never sees Guest A's run
    const listB = await apiJson('GET', '/api/v1/comparisons', undefined, tokenB);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.data.runs.some((r) => r.id === runId), false);
  });

  it('6. executes end-to-end API -> queue -> worker -> results, match filtering, export, and cancellation cleanly', async () => {
    const wsId = `ws_e2e_cmp_${crypto.randomUUID()}`;
    const userId = `u_e2e_${crypto.randomUUID()}`;
    const token = makeToken(userId, wsId, false);

    const doc1 = await createDocWithPages(wsId, userId, 'E2E_Source.txt', [
      {
        pageNumber: 1,
        rawText: '# 1. Service Availability\nProvider guarantees 99.9 percent monthly service uptime across all production regions.',
      },
      {
        pageNumber: 2,
        rawText: '# 2. Dispute Forum\nDisputes are governed by the laws of England and Wales.',
      },
    ]);
    const doc2 = await createDocWithPages(wsId, userId, 'E2E_Target.txt', [
      {
        pageNumber: 1,
        rawText: '# 1. Service Availability\nProvider guarantees 99.9 percent monthly service uptime across all production regions.',
      },
    ]);

    const createRes = await apiJson(
      'POST',
      '/api/v1/comparisons',
      {
        mode: 'one_to_one',
        sourceDocumentIds: [doc1.doc.id],
        targetDocumentIds: [doc2.doc.id],
      },
      token
    );
    assert.equal(createRes.status, 202);
    const { runId, jobId } = createRes.body;
    assert.ok(runId);
    assert.ok(jobId);

    // Drain any prior queued test jobs until this comparison job is claimed and executed
    const worker = new BackgroundWorker('e2e_cmp_worker');
    let processedTargetJob = false;
    for (let i = 0; i < 20; i++) {
      const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
      if (!claimed) break;
      await worker.executeJobWithHeartbeat(claimed);
      if (claimed.id === jobId) {
        processedTargetJob = true;
        break;
      }
    }
    assert.equal(processedTargetJob, true, 'Worker should claim and execute comparison job');

    // Fetch completed run
    const getRes = await apiJson('GET', `/api/v1/comparisons/${runId}`, undefined, token);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.run.status, 'completed');
    assert.equal(getRes.body.data.job.status, 'succeeded');
    assert.ok(getRes.body.data.run.summary.exactOverlapPct > 0);
    assert.equal(getRes.body.data.run.structuralDiff.missingInTarget.length, 1);

    // Fetch filtered exact matches
    const matchesRes = await apiJson('GET', `/api/v1/comparisons/${runId}/matches?matchType=exact`, undefined, token);
    assert.equal(matchesRes.status, 200);
    assert.ok(matchesRes.body.data.matches.length >= 1);
    assert.equal(matchesRes.body.data.matches[0].matchType, 'exact');

    // Export Markdown & JSON reports
    const mdExportRes = await fetch(`${baseUrl}/api/v1/comparisons/${runId}/export?format=md`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(mdExportRes.status, 200);
    const mdText = await mdExportRes.text();
    assert.ok(mdText.includes('# DocxCheck Comparison Evidence Report'));
    assert.ok(mdText.includes('Dispute Forum'));

    const jsonExportRes = await apiJson('GET', `/api/v1/comparisons/${runId}/export?format=json`, undefined, token);
    assert.equal(jsonExportRes.status, 200);
    assert.equal(jsonExportRes.body.run.id, runId);

    // Cooperative job cancellation syncs comparison run status
    const cancelCreate = await apiJson(
      'POST',
      '/api/v1/comparisons',
      { mode: 'one_to_one', sourceDocumentIds: [doc1.doc.id], targetDocumentIds: [doc2.doc.id] },
      token
    );
    assert.equal(cancelCreate.status, 202);
    const cancelRes = await apiJson('POST', `/api/v1/jobs/${cancelCreate.body.jobId}/cancel`, undefined, token);
    assert.equal(cancelRes.status, 200);
    const cancelledRun = await apiJson('GET', `/api/v1/comparisons/${cancelCreate.body.runId}`, undefined, token);
    assert.equal(cancelledRun.body.data.run.status, 'cancelled');
  });
});
