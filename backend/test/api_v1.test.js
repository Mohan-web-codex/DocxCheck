process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../server');

describe('Authoritative Express API v1 Endpoints', () => {
  let server;
  let baseUrl;

  before(async () => {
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
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('POST /api/v1/auth/guest establishes anonymous session with JWT and workspace', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.user.isAnonymous, true);
    assert.equal(body.data.user.tier, 'guest');
    assert.ok(body.data.workspace.id);
    assert.ok(body.data.token);
    assert.ok(body.meta.requestId);
  });

  test('POST /api/v1/auth/link validates email and rejects malformed addresses', async () => {
    const guestRes = await fetch(`${baseUrl}/api/v1/auth/guest`, { method: 'POST' });
    const { token } = (await guestRes.json()).data;

    // Bad email request
    const badRes = await fetch(`${baseUrl}/api/v1/auth/link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ email: 'not-an-email', password: 'ValidPassword123!' }),
    });
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(badBody.error.code, 'VALIDATION_ERROR');

    // Valid email request
    const goodRes = await fetch(`${baseUrl}/api/v1/auth/link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ email: 'researcher@oxford.ac.uk', password: 'ValidPassword123!' }),
    });
    assert.equal(goodRes.status, 200);
    const goodBody = await goodRes.json();
    assert.equal(goodBody.success, true);
    assert.equal(goodBody.data.user.isAnonymous, false);
    assert.equal(goodBody.data.user.tier, 'registered_free');
  });

  test('GET /api/v1/quotas enforces authentication and returns guest tier limits', async () => {
    // Unauthenticated request
    const unauthRes = await fetch(`${baseUrl}/api/v1/quotas`);
    assert.equal(unauthRes.status, 401);
    const unauthBody = await unauthRes.json();
    assert.equal(unauthBody.error.code, 'UNAUTHORIZED');

    // Authenticated guest request
    const guestRes = await fetch(`${baseUrl}/api/v1/auth/guest`, { method: 'POST' });
    const { token } = (await guestRes.json()).data;

    const authRes = await fetch(`${baseUrl}/api/v1/quotas`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(authRes.status, 200);
    const body = await authRes.json();
    assert.equal(body.success, true);
    assert.equal(body.data.tier, 'guest');
    assert.equal(body.data.unrestricted, true);
    assert.equal(body.data.policy.maxUploadsPerDay, 100000);
    assert.equal(body.data.policy.maxBytesPerFile, 50 * 1024 * 1024);
    assert.ok(body.data.usage);
  });

  test('POST /api/v1/documents/upload generates pre-signed quarantine upload session', async () => {
    const guestRes = await fetch(`${baseUrl}/api/v1/auth/guest`, { method: 'POST' });
    const { token } = (await guestRes.json()).data;

    const res = await fetch(`${baseUrl}/api/v1/documents/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        filename: 'protocol_review.pdf',
        declaredSizeBytes: 2048,
        declaredMimeType: 'application/pdf',
        clientSha256: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.uploadUrl);
    assert.ok(body.data.storagePath);
    assert.ok(body.data.uploadSessionId);
  });

  test('GET /api/v1/jobs/:id returns 404 for unknown job ID', async () => {
    const guestRes = await fetch(`${baseUrl}/api/v1/auth/guest`, { method: 'POST' });
    const { token } = (await guestRes.json()).data;

    const res = await fetch(`${baseUrl}/api/v1/jobs/non-existent-job-uuid`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, 'JOB_NOT_FOUND');
  });

  test('V1 Catchall returns standardized JSON 404 envelope', async () => {
    const res = await fetch(`${baseUrl}/api/v1/unmapped-endpoint-path`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.ok(body.error.requestId);
  });
});
