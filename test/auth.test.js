const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createAuthMiddleware } = require('../src/middleware/auth');

const TEST_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';
const authMiddleware = createAuthMiddleware(TEST_SECRET);

function createMockReqRes(authHeader) {
  const req = {
    header: (name) => (name.toLowerCase() === 'authorization' ? authHeader : null),
    id: 'req_test_123',
  };
  let responseStatus = 200;
  let responseData = null;

  const res = {
    status: (code) => {
      responseStatus = code;
      return res;
    },
    json: (data) => {
      responseData = data;
      return res;
    },
  };

  return { req, res, getStatus: () => responseStatus, getData: () => responseData };
}

describe('Authentication Middleware (Unit)', () => {
  test('returns 401 when Authorization header is absent', () => {
    const { req, res, getStatus, getData } = createMockReqRes(null);
    let nextCalled = false;

    authMiddleware(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
    assert.equal(getData().error.code, 'UNAUTHORIZED');
    assert.equal(getData().error.requestId, 'req_test_123');
  });

  test('returns 401 when token is forged or invalid signature', () => {
    const { req, res, getStatus, getData } = createMockReqRes('Bearer forged.invalid.token');
    let nextCalled = false;

    authMiddleware(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
    assert.equal(getData().error.code, 'INVALID_TOKEN');
  });

  test('returns 401 when token is expired', () => {
    const expiredToken = jwt.sign(
      { _id: 'user_123', phone: '+14155552671' },
      TEST_SECRET,
      { expiresIn: -10 } // already expired
    );

    const { req, res, getStatus, getData } = createMockReqRes(`Bearer ${expiredToken}`);
    let nextCalled = false;

    authMiddleware(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
    assert.equal(getData().error.code, 'TOKEN_EXPIRED');
  });

  test('calls next() and populates req.user when token is valid', () => {
    const validToken = jwt.sign(
      { _id: 'user_123', phone: '+14155552671' },
      TEST_SECRET,
      { expiresIn: '1h' }
    );

    const { req, res } = createMockReqRes(`Bearer ${validToken}`);
    let nextCalled = false;

    authMiddleware(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(req.user._id, 'user_123');
    assert.equal(req.user.phone, '+14155552671');
  });
});
