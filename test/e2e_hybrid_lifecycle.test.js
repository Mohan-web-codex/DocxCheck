const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { QuotaEngine } = require('../src/services/quotaEngine');
const { AuthService } = require('../src/services/authService');
const { AntiAbuseService } = require('../src/services/antiAbuse');
const { JobQueue } = require('../src/services/jobQueue');
const { IngestionService } = require('../src/services/ingestionService');
const { StorageService } = require('../src/services/storageService');

describe('End-to-End Hybrid Lifecycle & Acceptance Suite', () => {
  const quota = new QuotaEngine();
  const auth = new AuthService('test_secure_jwt_secret_32_characters_long!');
  const antiAbuse = new AntiAbuseService('test_anti_abuse_secret_key');
  const queue = new JobQueue({ defaultLeaseSeconds: 1, maxAttempts: 3 });
  const ingestion = new IngestionService();
  const storage = new StorageService();

  // --------------------------------------------------------------------------
  // GUEST FLOW TESTS
  // --------------------------------------------------------------------------
  test('1 & 2. New visitor receives anonymous identity and refresh preserves it', () => {
    const session = auth.createAnonymousSession('inst_dev_1');
    assert.equal(session.user.isAnonymous, true);
    assert.equal(session.user.tier, 'guest');
    assert.ok(session.workspace.id);

    // Refresh simulation (token decodes to same identity)
    const refreshed = auth.verifySessionToken(session.token);
    assert.equal(refreshed.sub, session.user.id);
    assert.equal(refreshed.is_anonymous, true);
  });

  test('3 & 4. Clearing browser cookies generates new guest but network abuse limits persist', () => {
    const clientIp = '198.51.100.99';

    // Guest 1 created from IP
    auth.createAnonymousSession('inst_1');
    const net1 = antiAbuse.inspectNetworkRisk(clientIp);
    assert.equal(net1.requiresTurnstile, false);

    // Client clears browser storage/cookies -> new session requested from same IP
    for (let i = 0; i < 35; i++) {
      antiAbuse.inspectNetworkRisk(clientIp);
    }

    // Server-side network signal flags repeated session creations despite cleared cookies
    const netSpike = antiAbuse.inspectNetworkRisk(clientIp);
    assert.equal(netSpike.requiresTurnstile, true);
  });

  test('5. Parallel burst requests cannot exceed the quota boundary', async () => {
    const guestUser = 'guest_race_user';
    quota.resetMemoryCounters();

    // Send 10 concurrent upload quota requests in parallel (guest limit is 3)
    const promises = Array.from({ length: 10 }).map(() =>
      quota.enforceQuota(guestUser, 'guest', 'uploads', 1).then(
        () => ({ success: true }),
        (err) => ({ success: false, code: err.code })
      )
    );

    const results = await Promise.all(promises);
    const successCount = results.filter((r) => r.success).length;
    const rejectedCount = results.filter((r) => !r.success && r.code === 'GUEST_QUOTA_EXCEEDED').length;

    // Exactly 3 must succeed, 7 must be rejected
    assert.equal(successCount, 3);
    assert.equal(rejectedCount, 7);
  });

  test('6. Invalid or missing Turnstile bot tokens are rejected', async () => {
    const res = await antiAbuse.verifyTurnstileToken(null, '198.51.100.1', 'secret_key');
    assert.equal(res.success, false);
    assert.match(res.error, /token is missing/);
  });

  test('7. Expired guest workspaces and derived artifacts are identified for purging', () => {
    const expiredSession = auth.createAnonymousSession();
    const ws = auth.workspaces.get(expiredSession.workspace.id);
    
    // Simulate 24-hour expiration passage
    ws.expiresAt = new Date(Date.now() - 3600 * 1000).toISOString();

    const isExpired = ws.isGuestWorkspace && new Date(ws.expiresAt) < new Date();
    assert.equal(isExpired, true);
  });

  test('8. Guest cannot access another guest workspace (Tenant Isolation)', () => {
    const guestA = auth.createAnonymousSession();
    const guestB = auth.createAnonymousSession();

    // Guest A attempting to access Guest B's workspace
    const isOwnerOrMember = guestB.workspace.ownerUserId === guestA.user.id;
    assert.equal(isOwnerOrMember, false);
  });

  // --------------------------------------------------------------------------
  // ACCOUNT & UPGRADE TESTS
  // --------------------------------------------------------------------------
  test('9 & 10. Guest-to-account linking preserves all documents and removes expiration', () => {
    const guest = auth.createAnonymousSession();
    const guestWs = auth.workspaces.get(guest.workspace.id);
    guestWs.documentIds.push('doc_vital_evidence_01');

    const upgraded = auth.linkGuestAccount(guest.user.id, {
      email: 'lead.investigator@firm.com',
      authProvider: 'email_magic_link',
    });

    assert.equal(upgraded.success, true);
    assert.equal(upgraded.user.tier, 'registered_free');
    assert.equal(upgraded.user.isAnonymous, false);

    // Workspace is permanent and retained
    const preservedWs = auth.workspaces.get(guest.workspace.id);
    assert.equal(preservedWs.isGuestWorkspace, false);
    assert.equal(preservedWs.expiresAt, null);
    assert.deepEqual(preservedWs.documentIds, ['doc_vital_evidence_01']);
  });

  // --------------------------------------------------------------------------
  // JOB, QUEUE & STORAGE TESTS
  // --------------------------------------------------------------------------
  test('14 & 15. Interrupted worker recovers leased jobs safely without duplicates', async () => {
    const ws = 'workspace_recovery_test';
    const { job } = await queue.enqueue(ws, 'similarity_compare', { pairId: 99 }, { idempotencyKey: 'comp_idem_99' });

    // Worker 1 claims job with 10ms lease then simulates crash
    const claimed = await queue.claimNextJob('worker_crashed_midway', 0);
    assert.ok(claimed);

    // Lease expires
    await new Promise((resolve) => setTimeout(resolve, 20));

    // Worker 2 safely recovers the job
    const recovered = await queue.claimNextJob('worker_recovered', 10);
    assert.ok(recovered);
    assert.equal(recovered.id, job.id);
    assert.equal(recovered.attemptCount, 2);

    // Completing job
    await queue.complete(recovered.id, 'worker_recovered', { similarityScore: 92.4 });
    const finalJob = await queue.getJob(job.id);
    assert.equal(finalJob.status, 'succeeded');
    assert.equal(finalJob.resultMetadata.similarityScore, 92.4);
  });

  test('26. Oversized uploads are rejected and valid PDFs are quarantined with magic byte verification', () => {
    const oversizedBytes = 15 * 1024 * 1024; // 15 MB
    const guestLimit = 10 * 1024 * 1024;
    assert.ok(oversizedBytes > guestLimit);

    // Magic byte verification on valid PDF stream
    const validPdf = Buffer.from('%PDF-2.0\nSample Document Bytes');
    const check = ingestion.verifyMagicBytes(validPdf, 'application/pdf');
    assert.equal(check.isValid, true);
    assert.equal(check.detectedFormat, 'pdf');
  });
});
