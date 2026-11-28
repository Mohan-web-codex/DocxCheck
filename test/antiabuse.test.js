const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { AntiAbuseService } = require('../src/services/antiAbuse');

describe('Anti-Abuse & Bot Protection Service', () => {
  const service = new AntiAbuseService('test_anti_abuse_secret_key');

  test('extracts verified client IP from trusted headers and ignores untrusted', () => {
    const req1 = {
      headers: {
        'x-vercel-ip': '203.0.113.195',
        'x-forwarded-for': '198.51.100.1, 192.168.1.1', // untrusted spoof attempt
      },
    };
    assert.equal(service.extractClientIp(req1), '203.0.113.195');

    const req2 = {
      headers: {
        'cf-connecting-ip': '198.51.100.50',
      },
    };
    assert.equal(service.extractClientIp(req2), '198.51.100.50');
  });

  test('generates consistent, privacy-preserving HMAC-SHA256 IP hash', () => {
    const ip = '198.51.100.42';
    const hash1 = service.hashIp(ip);
    const hash2 = service.hashIp(ip);

    assert.equal(hash1, hash2);
    assert.notEqual(hash1, ip);
    assert.equal(hash1.length, 64);
  });

  test('enforces burst limits and flags high burst requests for Turnstile challenges', () => {
    const testIp = '192.0.2.88';

    // Normal traffic
    for (let i = 0; i < 25; i++) {
      const status = service.inspectNetworkRisk(testIp);
      assert.equal(status.requiresTurnstile, false);
      assert.equal(status.isThrottled, false);
    }

    // Traffic crossing 30 requests/minute requires Turnstile
    for (let i = 0; i < 10; i++) {
      service.inspectNetworkRisk(testIp);
    }
    const statusAt35 = service.inspectNetworkRisk(testIp);
    assert.equal(statusAt35.requiresTurnstile, true);
  });

  test('validates Turnstile tokens with mock/test bypass and rejects missing tokens', async () => {
    const passResult = await service.verifyTurnstileToken('test_turnstile_pass', '198.51.100.1', null);
    assert.equal(passResult.success, true);

    const failResult = await service.verifyTurnstileToken(null, '198.51.100.1', 'mock_secret');
    assert.equal(failResult.success, false);
    assert.match(failResult.error, /token is missing/);
  });
});
