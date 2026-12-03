const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { AuthService } = require('../src/services/authService');

describe('Hybrid Auth & Account Linking Service', () => {
  let auth;

  beforeEach(() => {
    auth = new AuthService('test_jwt_secret_32_chars_minimum_entropy!');
  });

  test('creates anonymous session with is_anonymous: true claim', () => {
    const session = auth.createAnonymousSession('inst_abc123');

    assert.ok(session.user.id);
    assert.equal(session.user.isAnonymous, true);
    assert.equal(session.user.tier, 'guest');
    assert.ok(session.workspace.id);
    assert.equal(session.workspace.isGuestWorkspace, true);
    assert.ok(session.expiresAt);

    // Verify token payload
    const decoded = auth.verifySessionToken(session.token);
    assert.equal(decoded.sub, session.user.id);
    assert.equal(decoded.is_anonymous, true);
    assert.equal(decoded.role, 'authenticated');
  });

  test('links anonymous guest to registered account without data loss', () => {
    const session = auth.createAnonymousSession('inst_abc123');
    const guestId = session.user.id;
    const workspaceId = session.workspace.id;

    const linkResult = auth.linkGuestAccount(guestId, {
      email: 'analyst@enterprise.com',
      authProvider: 'google_oauth',
    });

    assert.equal(linkResult.success, true);
    assert.equal(linkResult.user.id, guestId);
    assert.equal(linkResult.user.isAnonymous, false);
    assert.equal(linkResult.user.email, 'analyst@enterprise.com');
    assert.equal(linkResult.user.tier, 'registered_free');
    assert.equal(linkResult.user.expiresAt, null); // Indefinite retention

    // Verify workspace ownership was preserved
    const updatedWs = auth.workspaces.get(workspaceId);
    assert.equal(updatedWs.ownerUserId, guestId);
    assert.equal(updatedWs.isGuestWorkspace, false);
    assert.equal(updatedWs.expiresAt, null);

    // Verify permanent token claims
    const decoded = auth.verifySessionToken(linkResult.token);
    assert.equal(decoded.sub, guestId);
    assert.equal(decoded.email, 'analyst@enterprise.com');
    assert.equal(decoded.is_anonymous, false);
  });
});
