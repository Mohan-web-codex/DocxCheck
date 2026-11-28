const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { validateEnv } = require('../src/config/env');

describe('Config & Environment Validation', () => {
  test('rejects fallback_secret_key in any environment', () => {
    assert.throws(() => {
      validateEnv({
        NODE_ENV: 'development',
        JWT_SECRET: 'fallback_secret_key',
        MONGODB_URI: 'mongodb://localhost:27017/test',
      });
    }, /at least 32 characters long and cannot use well-known fallback strings/);
  });

  test('rejects short JWT secrets (< 32 chars)', () => {
    assert.throws(() => {
      validateEnv({
        NODE_ENV: 'development',
        JWT_SECRET: 'too_short_secret',
        MONGODB_URI: 'mongodb://localhost:27017/test',
      });
    }, /must be at least 32 characters long/);
  });

  test('accepts strong JWT secrets', () => {
    const config = validateEnv({
      NODE_ENV: 'development',
      JWT_SECRET: 'this_is_a_very_strong_and_secure_jwt_secret_32_chars!',
      MONGODB_URI: 'mongodb://localhost:27017/test',
      PORT: '5001',
    });

    assert.equal(config.port, 5001);
    assert.equal(config.jwtSecret, 'this_is_a_very_strong_and_secure_jwt_secret_32_chars!');
  });
});
