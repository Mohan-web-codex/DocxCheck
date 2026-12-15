/**
 * DocxCheck - HTTP Sliding-Window Burst Rate Limiter Middleware
 * Protects all /api/v1 endpoints against abusive automated bursts while
 * preserving smooth legitimate polling and interactive client usage.
 */

const { antiAbuseService } = require('../services/antiAbuse');

const DEFAULT_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_TRACKED_KEYS = 10000;

/**
 * Classifies an incoming /api/v1 request path & method into a bucket with an appropriate threshold.
 */
function resolveRateLimitBucket(req) {
  const path = req.path || req.originalUrl || '';
  const method = (req.method || 'GET').toUpperCase();

  // Polling / read-only diagnostic endpoints get generous ceiling so worker polling never trips
  if (method === 'GET' && (path.startsWith('/jobs') || path.startsWith('/quotas') || path.startsWith('/settings'))) {
    return { bucket: 'poll', maxRequests: 600 };
  }

  // Anonymous guest session bootstrapper
  if (path.startsWith('/auth/guest')) {
    return { bucket: 'auth_guest', maxRequests: 120 };
  }

  // Standard auth routes
  if (path.startsWith('/auth/')) {
    return { bucket: 'auth', maxRequests: 180 };
  }

  // Heavy AI / worker / upload / export write routes
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    return { bucket: 'write', maxRequests: 300 };
  }

  return { bucket: 'read', maxRequests: 600 };
}

function createRateLimiter(options = {}) {
  const windowMs = options.windowMs || DEFAULT_WINDOW_MS;
  const hitLog = new Map();

  function pruneOldTimestamps(timestamps, cutoff) {
    let idx = 0;
    while (idx < timestamps.length && timestamps[idx] <= cutoff) {
      idx += 1;
    }
    if (idx > 0) {
      timestamps.splice(0, idx);
    }
  }

  function middleware(req, res, next) {
    // Allow preflight OPTIONS freely
    if ((req.method || '').toUpperCase() === 'OPTIONS') {
      return next();
    }

    const { bucket, maxRequests: defaultMax } = resolveRateLimitBucket(req);
    const maxRequests = options.maxRequestsOverride?.[bucket] || defaultMax;

    const ip = antiAbuseService.extractClientIp(req) || '127.0.0.1';
    const identity = req.user?.id ? `u:${req.user.id}` : `ip:${ip}`;
    const key = `${bucket}:${identity}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    // Lazy bound check to keep memory bounded cleanly
    if (hitLog.size > MAX_TRACKED_KEYS) {
      for (const [k, ts] of hitLog.entries()) {
        pruneOldTimestamps(ts, cutoff);
        if (ts.length === 0) hitLog.delete(k);
        if (hitLog.size <= MAX_TRACKED_KEYS * 0.75) break;
      }
    }

    let timestamps = hitLog.get(key);
    if (!timestamps) {
      timestamps = [];
      hitLog.set(key, timestamps);
    }

    pruneOldTimestamps(timestamps, cutoff);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0] || now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          resource: bucket,
          limit: maxRequests,
          used: timestamps.length,
          retryAfterSeconds,
          resetAt: new Date(oldest + windowMs).toISOString(),
          message: `Too many requests to ${bucket} endpoints. Please retry in ${retryAfterSeconds}s.`,
          requestId: req.id,
        },
      });
    }

    timestamps.push(now);
    return next();
  }

  middleware.reset = () => hitLog.clear();
  return middleware;
}

module.exports = {
  createRateLimiter,
  resolveRateLimitBucket,
};
