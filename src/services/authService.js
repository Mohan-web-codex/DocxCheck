/**
 * DocxCheck - Hybrid Auth & Account Linking Service
 * Issues anonymous sessions for instant workspace access and seamlessly links
 * guest workspaces to registered accounts (Email Magic Link / Google OAuth) without data loss.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

class AuthService {
  constructor(jwtSecret = process.env.JWT_SECRET || 'test_jwt_secret_32_chars_minimum_entropy!') {
    this.jwtSecret = jwtSecret;
    // In-memory registry of guest and registered sessions
    this.users = new Map();
    this.workspaces = new Map();
  }

  /**
   * Establishes an anonymous guest session.
   * Generates a stable UUID and signed JWT with is_anonymous: true claim.
   */
  createAnonymousSession(installationId = null) {
    const userId = crypto.randomUUID();
    const workspaceId = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24h retention

    const user = {
      id: userId,
      isAnonymous: true,
      tier: 'guest',
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    const workspace = {
      id: workspaceId,
      name: 'Guest Workspace',
      ownerUserId: userId,
      isGuestWorkspace: true,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      documentIds: [],
    };

    this.users.set(userId, user);
    this.workspaces.set(workspaceId, workspace);

    const token = jwt.sign(
      {
        sub: userId,
        workspace_id: workspaceId,
        is_anonymous: true,
        role: 'authenticated',
      },
      this.jwtSecret,
      { expiresIn: '24h' }
    );

    return {
      user,
      workspace,
      token,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Verifies and decodes an incoming JWT token.
   */
  verifySessionToken(token) {
    if (!token) return null;
    try {
      const decoded = jwt.verify(token, this.jwtSecret);
      return decoded;
    } catch {
      return null;
    }
  }

  /**
   * Links an anonymous guest session to a permanent account identity.
   * Preserves ownership of all existing documents, comparisons, and workspaces.
   */
  linkGuestAccount(guestUserId, permanentIdentity) {
    const { email, authProvider = 'email_magic_link' } = permanentIdentity;

    if (!email) {
      throw new Error('Valid email is required for account linking.');
    }

    const guestUser = this.users.get(guestUserId);
    if (!guestUser) {
      throw new Error(`Guest user ${guestUserId} not found or expired.`);
    }

    // Convert guest user to registered account
    guestUser.isAnonymous = false;
    guestUser.email = email;
    guestUser.authProvider = authProvider;
    guestUser.tier = 'registered_free';
    guestUser.expiresAt = null; // Indefinite retention

    // Update guest workspace to permanent
    for (const [wsId, ws] of this.workspaces.entries()) {
      if (ws.ownerUserId === guestUserId) {
        ws.isGuestWorkspace = false;
        ws.expiresAt = null;
        ws.name = `${email.split('@')[0]}'s Workspace`;
      }
    }

    // Issue permanent account JWT
    const permanentToken = jwt.sign(
      {
        sub: guestUserId,
        email,
        is_anonymous: false,
        role: 'authenticated',
      },
      this.jwtSecret,
      { expiresIn: '30d' }
    );

    return {
      success: true,
      user: guestUser,
      token: permanentToken,
      message: 'Account linked successfully. All documents preserved.',
    };
  }
}

const authService = new AuthService();

module.exports = {
  AuthService,
  authService,
};
