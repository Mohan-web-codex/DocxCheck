const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { generateSecureOtp, hashOtp, verifyOtpHash } = require('../src/utils/security');

describe('Security Utilities', () => {
  test('generates 6-digit numeric OTP', () => {
    for (let i = 0; i < 50; i++) {
      const otp = generateSecureOtp();
      assert.match(otp, /^\d{6}$/);
      const num = parseInt(otp, 10);
      assert.ok(num >= 100000 && num <= 999999);
    }
  });

  test('hashes and verifies OTP correctly', () => {
    const otp = '849201';
    const hash = hashOtp(otp);

    assert.notEqual(otp, hash);
    assert.equal(hash.length, 64); // SHA-256 hex length
    assert.ok(verifyOtpHash(otp, hash));
    assert.ok(!verifyOtpHash('000000', hash));
    assert.ok(!verifyOtpHash('849200', hash));
  });

  test('handles null/undefined OTP candidates safely', () => {
    const hash = hashOtp('123456');
    assert.ok(!verifyOtpHash(null, hash));
    assert.ok(!verifyOtpHash('', hash));
    assert.ok(!verifyOtpHash(undefined, hash));
  });
});
