/**
 * DocxCheck - Hybrid Auth & Account Linking Service
 * Issues anonymous sessions for instant workspace access and seamlessly links
 * guest workspaces to registered accounts (Email Magic Link / Google OAuth) without data loss.
 * Supports Supabase PostgreSQL persistence with seamless in-memory fallback.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getPool, isLiveDbEnabled } = require('../db/pool');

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
   * Synchronously returns session payload and asynchronously persists to PostgreSQL
   * (auth.users, profiles, workspaces, workspace_members, account_entitlements,
   * guest_session_signals) via session.persisted when live DB is active.
   */
  createAnonymousSession(installationId = null, options = {}) {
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

    const session = {
      user,
      workspace,
      token,
      expiresAt: expiresAt.toISOString(),
      persisted: null,
    };

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        session.persisted = (async () => {
          for (let attempt = 1; attempt <= 3; attempt++) {
            let client;
            try {
              client = await pool.connect();
              await client.query('BEGIN;');

              // 1. Insert anonymous user into auth.users
              await client.query(
                `INSERT INTO auth.users (id, role, aud, is_anonymous, created_at, updated_at, raw_user_meta_data)
                 VALUES ($1, 'authenticated', 'authenticated', true, NOW(), NOW(), $2);`,
                [userId, JSON.stringify({ is_guest: true, tier: 'guest' })]
              );

              // 2. Insert profile record
              await client.query(
                `INSERT INTO profiles (id, is_anonymous, created_at, updated_at)
                 VALUES ($1, true, NOW(), NOW())
                 ON CONFLICT (id) DO NOTHING;`,
                [userId]
              );

              // 3. Insert workspace
              await client.query(
                `INSERT INTO workspaces (id, name, owner_user_id, is_guest_workspace, expires_at)
                 VALUES ($1, 'Guest Workspace', $2, true, $3);`,
                [workspaceId, userId, expiresAt]
              );

              // 4. Insert workspace membership
              await client.query(
                `INSERT INTO workspace_members (workspace_id, user_id, role)
                 VALUES ($1, $2, 'owner');`,
                [workspaceId, userId]
              );

              // 5. Insert account entitlements
              await client.query(
                `INSERT INTO account_entitlements (
                   user_id, tier, max_documents, max_storage_bytes, max_file_size_bytes, max_pages_per_doc,
                   daily_ai_chat_limit, daily_comparison_limit, daily_translation_limit, daily_summary_limit,
                   daily_conversion_limit, retention_hours
                 )
                 VALUES ($1, 'guest', 3, 52428800, 10485760, 40, 5, 2, 1, 2, 3, 24)
                 ON CONFLICT (user_id) DO NOTHING;`,
                [userId]
              );

              // 6. Record guest session signals
              const instHash = options.installationIdHash || (installationId ? crypto.createHash('sha256').update(installationId).digest('hex') : crypto.randomBytes(16).toString('hex'));
              const ipHash = options.ipHash || (options.clientIp ? crypto.createHash('sha256').update(options.clientIp).digest('hex') : crypto.randomBytes(16).toString('hex'));
              await client.query(
                `INSERT INTO guest_session_signals (user_id, installation_id_hash, ip_hmac_hash)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (user_id) DO NOTHING;`,
                [userId, instHash, ipHash]
              );

              await client.query('COMMIT;');
              client.release();
              return;
            } catch (dbErr) {
              if (client) {
                await client.query('ROLLBACK;').catch(() => {});
                client.release(true);
              }
              if (attempt < 3) {
                await new Promise((r) => setTimeout(r, attempt * 300));
                continue;
              }
              console.error('[AuthService] DB guest session persistence error:', dbErr.message);
              throw dbErr;
            }
          }
        })();
      }
    }

    return session;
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
   * Updates PostgreSQL (auth.users, profiles, workspaces, account_entitlements) via linkResult.persisted.
   */
  linkGuestAccount(guestUserId, permanentIdentity) {
    const { email, authProvider = 'email_magic_link' } = permanentIdentity;

    if (!email) {
      throw new Error('Valid email is required for account linking.');
    }

    let guestUser = this.users.get(guestUserId);
    if (!guestUser && !isLiveDbEnabled()) {
      throw new Error(`Guest user ${guestUserId} not found or expired.`);
    }

    if (!guestUser) {
      guestUser = {
        id: guestUserId,
        isAnonymous: false,
        email,
        authProvider,
        tier: 'registered_free',
        expiresAt: null,
      };
      this.users.set(guestUserId, guestUser);
    } else {
      guestUser.isAnonymous = false;
      guestUser.email = email;
      guestUser.authProvider = authProvider;
      guestUser.tier = 'registered_free';
      guestUser.expiresAt = null;
    }

    // Update guest workspace to permanent in memory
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

    const linkResult = {
      success: true,
      user: guestUser,
      token: permanentToken,
      message: 'Account linked successfully. All documents preserved.',
      persisted: null,
    };

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        linkResult.persisted = (async () => {
          let client;
          try {
            client = await pool.connect();
            await client.query('BEGIN;');

            // Update auth.users
            await client.query(
              `UPDATE auth.users
               SET email = $1, is_anonymous = false, updated_at = NOW()
               WHERE id = $2;`,
              [email, guestUserId]
            );

            // Update profiles
            await client.query(
              `INSERT INTO profiles (id, email, full_name, is_anonymous, updated_at)
               VALUES ($1, $2, $3, false, NOW())
               ON CONFLICT (id)
               DO UPDATE SET email = $2, is_anonymous = false, updated_at = NOW();`,
              [guestUserId, email, email.split('@')[0]]
            );

            // Update workspace to permanent
            await client.query(
              `UPDATE workspaces
               SET is_guest_workspace = false, expires_at = NULL, name = $1, updated_at = NOW()
               WHERE owner_user_id = $2;`,
              [`${email.split('@')[0]}'s Workspace`, guestUserId]
            );

            // Upgrade account entitlements
            await client.query(
              `UPDATE account_entitlements
               SET tier = 'registered_free', max_documents = 20, max_storage_bytes = 524288000,
                   max_file_size_bytes = 52428800, max_pages_per_doc = 200, daily_ai_chat_limit = 100,
                   daily_comparison_limit = 25, daily_translation_limit = 20, daily_summary_limit = 30,
                   daily_conversion_limit = 20, retention_hours = 0, updated_at = NOW()
               WHERE user_id = $1;`,
              [guestUserId]
            );

            await client.query('COMMIT;');
            client.release();
          } catch (dbErr) {
            if (client) {
              await client.query('ROLLBACK;').catch(() => {});
              client.release(true);
            }
            console.error('[AuthService] DB account link error:', dbErr.message);
          }
        })();
      }
    }

    return linkResult;
  }
}

const authService = new AuthService();

module.exports = {
  AuthService,
  authService,
};
