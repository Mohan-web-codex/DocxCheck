/**
 * API Unification & Proxy Configuration Test Suite
 * Validates authoritative Express /api/v1 routes, health/readiness probes,
 * clean 404 retirement of legacy unversioned routes, and Next.js proxy rewrites.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_must_be_at_least_32_characters_long_for_security';

const app = require('../server');
const { closePool } = require('../src/db/pool');

describe('API Unification & Proxy Configuration Suite', () => {
  let server;
  let baseUrl;

  before(async () => {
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
    await closePool();
  });

  async function apiRequest(endpoint, options = {}) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const json = await res.json().catch(() => null);
    return {
      status: res.status,
      headers: res.headers,
      body: json,
    };
  }

  describe('1. Retired Legacy Routes Return Standardized JSON 404', () => {
    it('returns 404 for retired /api/auth/send-otp', async () => {
      const res = await apiRequest('/api/auth/send-otp', { method: 'POST' });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    });

    it('returns 404 for retired /api/analyze', async () => {
      const res = await apiRequest('/api/analyze', { method: 'POST' });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    });

    it('returns 404 for retired /api/summarize', async () => {
      const res = await apiRequest('/api/summarize', { method: 'POST' });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    });

    it('returns 404 for retired /api/history', async () => {
      const res = await apiRequest('/api/history', { method: 'GET' });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    });
  });

  describe('2. Authoritative Health & V1 Endpoints', () => {
    it('serves /healthz and /readyz cleanly', async () => {
      const h = await apiRequest('/healthz');
      assert.equal(h.status, 200);
      assert.equal(h.body.status, 'ok');

      const r = await apiRequest('/readyz');
      assert.equal(r.status, 200);
      assert.equal(r.body.status, 'ready');
    });

    it('enforces authentication on authoritative /api/v1/quotas', async () => {
      const res = await apiRequest('/api/v1/quotas');
      assert.equal(res.status, 401);
    });
  });

  describe('3. Next.js Reverse Proxy Configuration Verification', () => {
    it('verifies next.config.mjs exports production /api/v1 and health rewrites', async () => {
      const nextConfigModule = await import('../frontend/next.config.mjs');
      const nextConfig = nextConfigModule.default;
      assert.ok(typeof nextConfig.rewrites === 'function');

      const rewrites = await nextConfig.rewrites();
      assert.ok(Array.isArray(rewrites));

      const sourceMap = new Map(rewrites.map((r) => [r.source, r.destination]));

      assert.equal(sourceMap.get('/__dev/backend-lab'), '/dev-lab');
      assert.ok(sourceMap.get('/api/v1/:path*')?.includes('/api/v1/:path*'));
      assert.ok(sourceMap.get('/healthz')?.includes('/healthz'));
      assert.ok(sourceMap.get('/readyz')?.includes('/readyz'));
    });
  });
});
