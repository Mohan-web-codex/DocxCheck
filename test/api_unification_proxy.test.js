/**
 * API Unification and Proxy Configuration Test Suite
 * Validates preservation of legacy OTP authentication routes in Express,
 * authentication gating on legacy analysis routes, and Next.js proxy rewrite configuration.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_must_be_at_least_32_characters_long_for_security';

const mongoose = require('mongoose');
const { hashOtp } = require('../src/utils/security');
const app = require('../server');

describe('API Unification & Legacy Compatibility Suite', () => {
  let server;
  let baseUrl;
  const mockUserStore = new Map();

  before(async () => {
    // If MongoDB is not running in test environment, mock User model queries to prevent buffering timeout
    if (mongoose.connection.readyState !== 1) {
      const User = mongoose.model('User');
      User.findOneAndUpdate = async (filter, update) => {
        const existing = mockUserStore.get(filter.phone) || { _id: '507f1f77bcf86cd799439011', phone: filter.phone };
        const updated = { ...existing, ...update };
        mockUserStore.set(filter.phone, updated);
        return updated;
      };
      User.findOne = async (filter) => {
        const doc = mockUserStore.get(filter.phone);
        if (!doc) return null;
        return {
          ...doc,
          save: async function () {
            mockUserStore.set(filter.phone, this);
          },
        };
      };
    }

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

  describe('1. Legacy Phone OTP Authentication (Preserved)', () => {
    const testPhone = '+15550001122';

    it('rejects OTP generation when phone is missing or invalid', async () => {
      const res = await apiRequest('/api/auth/send-otp', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });

    it('successfully requests OTP for valid phone number', async () => {
      const res = await apiRequest('/api/auth/send-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: testPhone }),
      });
      assert.equal(res.status, 200);
      assert.ok(res.body.message.includes('OTP generated'));
      assert.equal(res.body.expiresInSeconds, 600);
    });

    it('rejects OTP verification with incorrect OTP code', async () => {
      const res = await apiRequest('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: testPhone, otp: '000000' }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'INVALID_OTP');
    });

    it('successfully verifies correct OTP and issues JWT token', async () => {
      const phone = '+15559998877';
      const knownOtp = '123456';
      mockUserStore.set(phone, {
        _id: '507f1f77bcf86cd799439011',
        phone,
        otpHash: hashOtp(knownOtp),
        otpExpires: new Date(Date.now() + 600000),
      });

      const res = await apiRequest('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone, otp: knownOtp }),
      });

      assert.equal(res.status, 200);
      assert.ok(res.body.token);
      assert.equal(res.body.message, 'Login successful');
    });

    it('rejects OTP verification when phone or OTP is missing', async () => {
      const res = await apiRequest('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: testPhone }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });
  });

  describe('2. Legacy Analysis & History Authentication Gates', () => {
    it('requires authentication for /api/analyze', async () => {
      const res = await apiRequest('/api/analyze', { method: 'POST' });
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    });

    it('requires authentication for /api/webscan', async () => {
      const res = await apiRequest('/api/webscan', { method: 'POST' });
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    });

    it('requires authentication for /api/summarize', async () => {
      const res = await apiRequest('/api/summarize', { method: 'POST' });
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    });

    it('requires authentication for /api/history', async () => {
      const res = await apiRequest('/api/history', { method: 'GET' });
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    });
  });

  describe('3. Next.js Reverse Proxy Configuration Verification', () => {
    it('verifies next.config.mjs exports all required proxy rewrites', async () => {
      const nextConfigModule = await import('../frontend/next.config.mjs');
      const nextConfig = nextConfigModule.default;
      assert.ok(typeof nextConfig.rewrites === 'function');

      const rewrites = await nextConfig.rewrites();
      assert.ok(Array.isArray(rewrites));

      const sourceMap = new Map(rewrites.map((r) => [r.source, r.destination]));

      // Verify dev console rewrite
      assert.equal(sourceMap.get('/__dev/backend-lab'), '/dev-lab');

      // Verify V1 API rewrite
      assert.ok(sourceMap.get('/api/v1/:path*')?.includes('/api/v1/:path*'));

      // Verify health check rewrite
      assert.ok(sourceMap.get('/healthz')?.includes('/healthz'));

      // Verify legacy preserved routes
      assert.ok(sourceMap.get('/api/auth/:path*')?.includes('/api/auth/:path*'));
      assert.ok(sourceMap.get('/api/analyze')?.includes('/api/analyze'));
      assert.ok(sourceMap.get('/api/webscan')?.includes('/api/webscan'));
      assert.ok(sourceMap.get('/api/summarize')?.includes('/api/summarize'));
      assert.ok(sourceMap.get('/api/history')?.includes('/api/history'));
    });
  });
});
