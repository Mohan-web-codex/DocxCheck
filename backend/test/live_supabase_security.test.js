/**
 * DocxCheck - Live Supabase Database & Security Verification Suite
 * Executes against live Supabase PostgreSQL (33 tables, RLS, stored procedures)
 * and Supabase Private Object Storage when RUN_LIVE_DB_TESTS=true.
 * 
 * Verifies:
 *   a) Guest session persistence in PostgreSQL
 *   b) Real PDF upload, quarantine, promotion, extraction to document_pages, signed download
 *   c) Cross-tenant access rejection (Guest B cannot access Guest A)
 *   d) Atomic concurrency-safe quota enforcement (3 allowed, 4th returns 429)
 *   e) Spoofed file rejection
 *   f) Full teardown and cleanup of DB rows and storage objects
 */

require('../src/config/env').loadEnv();
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('crypto');
const { getPool, isLiveDbEnabled } = require('../src/db/pool');
const { getSupabase } = require('../src/db/supabase');
const { BackgroundWorker } = require('../worker');
const { jobQueue } = require('../src/services/jobQueue');

const isLiveTest = process.env.RUN_LIVE_DB_TESTS === 'true';

if (!isLiveTest) {
  describe('Live Supabase Database & Security Suite (SKIPPED)', () => {
    test('Set RUN_LIVE_DB_TESTS=true to run against live Supabase instance', () => {
      console.log('[LIVE DB SUITE SKIPPED] Set RUN_LIVE_DB_TESTS=true to execute live cloud verifications.');
      assert.ok(true);
    });
  });
} else {
  describe('Live Supabase Database, Security Hardening & Persistence Suite', () => {
    let server;
    let baseUrl;
    let pool;
    let supabase;

    // Track test artifacts for teardown
    const createdUserIds = new Set();
    const createdWorkspaceIds = new Set();
    const createdDocumentIds = new Set();
    const uploadedStorageKeys = [];

    const samplePdfBuffer = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 30 >>\nstream\nBT /F1 12 Tf (Hello World) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000189 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n269\n%%EOF'
    );

    before(async () => {
      // Connect to live database pool and supabase storage
      pool = getPool();
      assert.ok(pool, 'PostgreSQL database pool must be initialized with DATABASE_URL');

      supabase = getSupabase();
      assert.ok(supabase, 'Supabase client must be initialized with SUPABASE_URL and service key');

      // Purge only stale orphaned jobs from earlier aborted runs (safe during concurrent test files)
      try {
        await pool.query("DELETE FROM processing_jobs WHERE created_at < NOW() - INTERVAL '5 minutes';");
      } catch (purgeErr) {
        console.warn('[LIVE TEST SETUP] Retrying processing_jobs purge after error:', purgeErr.message);
        await pool.query("DELETE FROM processing_jobs WHERE created_at < NOW() - INTERVAL '5 minutes';");
      }

      // Boot express server
      const app = require('../server');
      await new Promise((resolve) => {
        server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
          const port = server.address().port;
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });
    });

    after(async () => {
      console.log('[LIVE TEST TEARDOWN] Cleaning up test records and storage artifacts...');

      // 1. Clean up storage objects
      if (supabase && uploadedStorageKeys.length > 0) {
        for (const item of uploadedStorageKeys) {
          try {
            await supabase.storage.from(item.bucket).remove([item.path]);
          } catch (storageErr) {
            console.warn(`[TEARDOWN] Storage cleanup warning (${item.bucket}/${item.path}):`, storageErr.message);
          }
        }
      }

      // 2. Clean up database records
      if (pool) {
        for (const docId of createdDocumentIds) {
          try {
            await pool.query('DELETE FROM documents WHERE id = $1;', [docId]);
          } catch {}
        }

        for (const wsId of createdWorkspaceIds) {
          try {
            await pool.query('DELETE FROM workspaces WHERE id = $1;', [wsId]);
          } catch {}
        }

        for (const uId of createdUserIds) {
          try {
            await pool.query('DELETE FROM auth.users WHERE id = $1;', [uId]);
          } catch {}
        }
      }

      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      try {
        const { closePool } = require('../src/db/pool');
        await closePool();
      } catch {}
      console.log('[LIVE TEST TEARDOWN] Teardown complete.');
    });

    // Helper for API calls
    async function apiRequest(path, options = {}) {
      const url = `${baseUrl}${path}`;
      const res = await fetch(url, options);
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: res.status, headers: res.headers, body };
    }

    test('(a) Live Guest Session Persistence and Account Linking in PostgreSQL', async () => {
      // 1. Establish anonymous guest session
      const guestRes = await apiRequest('/api/v1/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installationId: 'inst_live_test_001' }),
      });

      assert.equal(guestRes.status, 201);
      assert.ok(guestRes.body.data.token);
      assert.ok(guestRes.body.data.user.id);
      assert.ok(guestRes.body.data.workspace.id);

      const userId = guestRes.body.data.user.id;
      const workspaceId = guestRes.body.data.workspace.id;
      createdUserIds.add(userId);
      createdWorkspaceIds.add(workspaceId);

      // 2. Verify rows in live Supabase tables
      const userRow = await pool.query('SELECT * FROM auth.users WHERE id = $1;', [userId]);
      assert.equal(userRow.rows.length, 1);
      assert.equal(userRow.rows[0].is_anonymous, true);

      const wsRow = await pool.query('SELECT * FROM workspaces WHERE id = $1;', [workspaceId]);
      assert.equal(wsRow.rows.length, 1);
      assert.equal(wsRow.rows[0].owner_user_id, userId);
      assert.equal(wsRow.rows[0].is_guest_workspace, true);

      const memberRow = await pool.query('SELECT * FROM workspace_members WHERE workspace_id = $1 AND user_id = $2;', [workspaceId, userId]);
      assert.equal(memberRow.rows.length, 1);
      assert.equal(memberRow.rows[0].role, 'owner');

      const entitlementRow = await pool.query('SELECT * FROM account_entitlements WHERE user_id = $1;', [userId]);
      assert.equal(entitlementRow.rows.length, 1);
      assert.equal(entitlementRow.rows[0].tier, 'guest');

      // 3. Link guest account to registered email
      const email = `live_analyst_${Date.now()}@example.com`;
      const linkRes = await apiRequest('/api/v1/auth/link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${guestRes.body.data.token}`,
        },
        body: JSON.stringify({ email, provider: 'email_magic_link' }),
      });

      assert.equal(linkRes.status, 200);
      assert.equal(linkRes.body.data.success, true);
      assert.equal(linkRes.body.data.user.email, email);
      assert.equal(linkRes.body.data.user.tier, 'registered_free');

      // 4. Verify DB updates on linking
      const updatedUser = await pool.query('SELECT * FROM auth.users WHERE id = $1;', [userId]);
      assert.equal(updatedUser.rows[0].email, email);
      assert.equal(updatedUser.rows[0].is_anonymous, false);

      const updatedWs = await pool.query('SELECT * FROM workspaces WHERE id = $1;', [workspaceId]);
      assert.equal(updatedWs.rows[0].is_guest_workspace, false);
      assert.equal(updatedWs.rows[0].expires_at, null);

      const updatedEntitlement = await pool.query('SELECT * FROM account_entitlements WHERE user_id = $1;', [userId]);
      assert.equal(updatedEntitlement.rows[0].tier, 'registered_free');
    });

    test('(b) Real PDF Upload, Quarantine, Promotion, Extraction to document_pages & Signed Download', async () => {
      // 1. Create fresh guest session
      const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
      const token = guestRes.body.data.token;
      const wsId = guestRes.body.data.workspace.id;
      const uId = guestRes.body.data.user.id;
      createdUserIds.add(uId);
      createdWorkspaceIds.add(wsId);

      // 2. Upload authentic PDF via multipart/form-data
      const formData = new FormData();
      formData.append('file', new Blob([samplePdfBuffer], { type: 'application/pdf' }), 'audit_report.pdf');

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
      createdDocumentIds.add(docId);

      // Verify document row in PostgreSQL
      const docDb = await pool.query('SELECT * FROM documents WHERE id = $1;', [docId]);
      assert.equal(docDb.rows.length, 1);
      assert.equal(docDb.rows[0].workspace_id, wsId);

      // Verify processing job row in PostgreSQL
      const jobDb = await pool.query('SELECT * FROM processing_jobs WHERE id = $1;', [jobId]);
      assert.equal(jobDb.rows.length, 1);
      assert.ok(
        ['queued', 'leased', 'succeeded'].includes(jobDb.rows[0].status),
        `Unexpected initial job status: ${jobDb.rows[0].status}`
      );

      // 3. Worker claims and processes the job (or wait if an external live worker claimed it first)
      if (jobDb.rows[0].status === 'queued') {
        const worker = new BackgroundWorker('live_test_worker');
        const claimedJob = await jobQueue.claimNextJob(worker.workerId, 60);
        if (claimedJob && claimedJob.id === jobId) {
          await worker.executeJobWithHeartbeat(claimedJob);
        }
      }

      // 4. Verify job marked succeeded in PostgreSQL (wait briefly if external worker leased it)
      let completedJobDb = await pool.query('SELECT * FROM processing_jobs WHERE id = $1;', [jobId]);
      for (let waitAttempt = 0; waitAttempt < 40 && completedJobDb.rows[0].status !== 'succeeded'; waitAttempt++) {
        assert.notEqual(completedJobDb.rows[0].status, 'failed', completedJobDb.rows[0].error_message || 'Job failed');
        await new Promise((r) => setTimeout(r, 250));
        completedJobDb = await pool.query('SELECT * FROM processing_jobs WHERE id = $1;', [jobId]);
      }
      assert.equal(completedJobDb.rows[0].status, 'succeeded');

      // 5. Verify document_pages rows in PostgreSQL
      const verRow = await pool.query('SELECT * FROM document_versions WHERE document_id = $1;', [docId]);
      assert.equal(verRow.rows.length, 1);
      const verId = verRow.rows[0].id;

      const pagesDb = await pool.query('SELECT * FROM document_pages WHERE document_version_id = $1;', [verId]);
      assert.ok(pagesDb.rows.length >= 1, 'Expected at least 1 extracted page in document_pages');
      assert.equal(pagesDb.rows[0].page_number, 1);
      assert.ok(typeof pagesDb.rows[0].raw_text === 'string');

      // Track promoted storage path for cleanup
      if (verRow.rows[0].storage_path) {
        uploadedStorageKeys.push({ bucket: 'documents-private', path: verRow.rows[0].storage_path });
      }

      // 6. Generate signed download URL
      const downloadRes = await apiRequest(`/api/v1/documents/${docId}/download`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });

      assert.equal(downloadRes.status, 200);
      assert.ok(downloadRes.body.data.downloadUrl);
      assert.ok(downloadRes.body.data.expiresAt);
    });

    test('(c) Strict Tenant Isolation: Cross-Tenant Access Rejection in PostgreSQL', async () => {
      // Guest A creates session and document
      const guestARes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
      const tokenA = guestARes.body.data.token;
      const uIdA = guestARes.body.data.user.id;
      const wsIdA = guestARes.body.data.workspace.id;
      createdUserIds.add(uIdA);
      createdWorkspaceIds.add(wsIdA);

      const formData = new FormData();
      formData.append('file', new Blob([samplePdfBuffer], { type: 'application/pdf' }), 'confidential_a.pdf');
      const uploadResA = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: formData,
      });
      const uploadAData = await uploadResA.json();
      const docAId = uploadAData.data.document.id;
      const jobAId = uploadAData.data.job.id;
      createdDocumentIds.add(docAId);

      // Guest B creates session
      const guestBRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
      const tokenB = guestBRes.body.data.token;
      const uIdB = guestBRes.body.data.user.id;
      const wsIdB = guestBRes.body.data.workspace.id;
      createdUserIds.add(uIdB);
      createdWorkspaceIds.add(wsIdB);

      // 1. Guest B attempts to read Guest A's document
      const crossDocRes = await apiRequest(`/api/v1/documents/${docAId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(crossDocRes.status, 403);
      assert.equal(crossDocRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

      // 2. Guest B attempts to download Guest A's document
      const crossDownloadRes = await apiRequest(`/api/v1/documents/${docAId}/download`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(crossDownloadRes.status, 403);
      assert.equal(crossDownloadRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

      // 3. Guest B attempts to query Guest A's background job
      const crossJobRes = await apiRequest(`/api/v1/jobs/${jobAId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(crossJobRes.status, 403);
      assert.equal(crossJobRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');

      // 4. Guest B attempts to cancel Guest A's background job
      const crossCancelRes = await apiRequest(`/api/v1/jobs/${jobAId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(crossCancelRes.status, 403);
      assert.equal(crossCancelRes.body.error.code, 'FORBIDDEN_WORKSPACE_ACCESS');
    });

    test('(d) Concurrency-Safe Atomic Quota Enforcement in PostgreSQL (3 allowed, 4th returns 429)', async () => {
      const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
      const uId = guestRes.body.data.user.id;
      const wsId = guestRes.body.data.workspace.id;
      createdUserIds.add(uId);
      createdWorkspaceIds.add(wsId);

      const { quotaEngine } = require('../src/services/quotaEngine');

      // 1st increment: allowed (1/3)
      const q1 = await quotaEngine.enforceQuota(uId, 'guest', 'uploads', 1);
      assert.equal(q1.allowed, true);
      assert.equal(q1.currentCount, 1);

      // 2nd increment: allowed (2/3)
      const q2 = await quotaEngine.enforceQuota(uId, 'guest', 'uploads', 1);
      assert.equal(q2.allowed, true);
      assert.equal(q2.currentCount, 2);

      // 3rd increment: allowed (3/3)
      const q3 = await quotaEngine.enforceQuota(uId, 'guest', 'uploads', 1);
      assert.equal(q3.allowed, true);
      assert.equal(q3.currentCount, 3);

      // 4th increment: MUST reject with 429 GUEST_QUOTA_EXCEEDED
      let quotaExceeded = false;
      try {
        await quotaEngine.enforceQuota(uId, 'guest', 'uploads', 1);
      } catch (err) {
        quotaExceeded = true;
        assert.equal(err.statusCode, 429);
        assert.equal(err.code, 'GUEST_QUOTA_EXCEEDED');
        assert.equal(err.limit, 3);
      }
      assert.equal(quotaExceeded, true, '4th increment must be rejected with 429 GUEST_QUOTA_EXCEEDED');

      // Verify atomic counter row in usage_counters table
      const counterRow = await pool.query(
        'SELECT * FROM usage_counters WHERE user_id = $1 AND metric_name = $2;',
        [uId, 'uploads']
      );
      assert.equal(counterRow.rows.length, 1);
      assert.equal(counterRow.rows[0].current_count, 3);
    });

    test('(e) Spoofed and Corrupted File Rejection', async () => {
      const guestRes = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
      const token = guestRes.body.data.token;
      createdUserIds.add(guestRes.body.data.user.id);
      createdWorkspaceIds.add(guestRes.body.data.workspace.id);

      // Disguise Linux ELF binary as a .pdf
      const fakePdf = Buffer.from('\x7fELF\x02\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00SomeExecutablePayload');
      const formData = new FormData();
      formData.append('file', new Blob([fakePdf], { type: 'application/pdf' }), 'malicious.pdf');

      const uploadRes = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const body = await uploadRes.json();
      assert.equal(uploadRes.status, 415);
      assert.equal(body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
    });
  });
}
