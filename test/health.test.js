const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

// Set safe test env before requiring server
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';
const app = require('../server');

describe('API Health & 404 Routing', () => {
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

  test('GET /healthz returns 200 with status ok and request id', async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.ok(typeof body.uptimeSeconds === 'number');
    assert.ok(res.headers.get('x-request-id'));
  });

  test('GET /readyz returns 200 with in-memory-fallback when DATABASE_URL is unset', async () => {
    const res = await fetch(`${baseUrl}/readyz`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ready');
    assert.equal(body.checks.database, 'in-memory-fallback');
    assert.equal(body.checks.mode, 'in-memory');
  });

  test('GET /non-existent-route returns JSON 404 with standard envelope', async () => {
    const res = await fetch(`${baseUrl}/api/v1/non-existent-route`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('content-type').split(';')[0], 'application/json');
    const body = await res.json();
    assert.ok(body.error);
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.match(body.error.message, /API route not found/);
    assert.ok(body.error.requestId);
  });
});
