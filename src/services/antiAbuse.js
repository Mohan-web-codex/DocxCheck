/**
 * DocxCheck - Multi-Layer Anti-Abuse & Bot Protection Service
 * Combines verified IP hashing, browser installation heuristics, burst throttling,
 * and Cloudflare Turnstile token validation.
 */

const crypto = require('crypto');
const { getPool, isLiveDbEnabled } = require('../db/pool');

class AntiAbuseService {
  constructor(secretKey = 'docxcheck_anti_abuse_hmac_secret') {
    this.secretKey = secretKey;
    this.networkBuckets = new Map(); // ipHash -> { count, lastTimestamp, isThrottled }
    this.installationSignals = new Map(); // instHash -> { userCount, firstSeen }
  }

  /**
   * Extracts verified client IP from trusted infrastructure headers.
   * Defends against spoofed X-Forwarded-For headers.
   */
  extractClientIp(req) {
    // Vercel Edge / Cloudflare verified headers
    const vercelIp = req.headers['x-vercel-ip'] || req.headers['x-real-ip'];
    const cfIp = req.headers['cf-connecting-ip'];

    if (vercelIp && typeof vercelIp === 'string') return vercelIp.trim();
    if (cfIp && typeof cfIp === 'string') return cfIp.trim();

    // Express trust-proxy computed client IP
    if (req.ip && typeof req.ip === 'string') {
      return req.ip.trim();
    }

    // Node.js direct socket connection
    if (req.socket && req.socket.remoteAddress) {
      return req.socket.remoteAddress;
    }

    return '127.0.0.1';
  }

  /**
   * Computes a privacy-preserving HMAC-SHA256 hash of the client IP.
   */
  hashIp(ipAddress) {
    return crypto.createHmac('sha256', this.secretKey).update(ipAddress || 'unknown').digest('hex');
  }

  /**
   * Hashes client-provided installation ID.
   */
  hashInstallationId(installationId) {
    if (!installationId) return null;
    return crypto.createHmac('sha256', this.secretKey).update(installationId).digest('hex');
  }

  /**
   * Evaluates burst rate limits and tracks guest identity creation per network.
   */
  inspectNetworkRisk(ipAddress) {
    const ipHash = this.hashIp(ipAddress);
    const now = Date.now();
    const windowMs = 60 * 1000; // 1-minute burst window

    const record = this.networkBuckets.get(ipHash) || { count: 0, windowStart: now };

    if (now - record.windowStart > windowMs) {
      // Reset window
      record.count = 1;
      record.windowStart = now;
    } else {
      record.count += 1;
    }

    this.networkBuckets.set(ipHash, record);

    if (isLiveDbEnabled()) {
      const pool = getPool();
      if (pool) {
        pool.query(
          `INSERT INTO network_abuse_signals (ip_hmac_hash, window_hour, guest_sessions_created, is_throttled, requires_turnstile)
           VALUES ($1, date_trunc('hour', NOW()), 1, $2, $3)
           ON CONFLICT (ip_hmac_hash, window_hour)
           DO UPDATE SET
             guest_sessions_created = network_abuse_signals.guest_sessions_created + 1,
             is_throttled = $2,
             requires_turnstile = $3,
             updated_at = NOW();`,
          [ipHash, record.count > 60, record.count > 30]
        ).catch(() => {
          // Non-blocking telemetry
        });
      }
    }

    // Graduated response
    if (record.count > 100) {
      const err = new Error('Too many requests from this network. Temporary cool-down enforced.');
      err.code = 'NETWORK_BURST_EXCEEDED';
      err.statusCode = 429;
      throw err;
    }

    return {
      ipHash,
      requiresTurnstile: (record.count > 30),
      isThrottled: (record.count > 60),
    };
  }

  /**
   * Validates a Cloudflare Turnstile token server-side.
   */
  async verifyTurnstileToken(token, clientIp, secretKey = process.env.TURNSTILE_SECRET_KEY) {
    // If no secret key is configured (local dev / test), allow bypass if token is 'test_turnstile_pass'
    if (!secretKey) {
      if (token === 'test_turnstile_pass' || process.env.NODE_ENV === 'test') {
        return { success: true };
      }
      return { success: false, error: 'TURNSTILE_SECRET_KEY is not configured.' };
    }

    if (!token) {
      return { success: false, error: 'Turnstile verification token is missing.' };
    }

    try {
      const formData = new URLSearchParams();
      formData.append('secret', secretKey);
      formData.append('response', token);
      if (clientIp) formData.append('remoteip', clientIp);

      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
      });

      const outcome = await res.json();
      return {
        success: Boolean(outcome.success),
        error: outcome['error-codes'] ? outcome['error-codes'].join(', ') : undefined,
      };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
}

const antiAbuseService = new AntiAbuseService();

module.exports = {
  AntiAbuseService,
  antiAbuseService,
};
