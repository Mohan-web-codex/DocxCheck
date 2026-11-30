/**
 * DocxCheck - Shared PostgreSQL Pool Provider
 * Manages connection pooling to Supabase PostgreSQL with SSL support.
 * Automatically falls back to in-memory mode during unit tests unless RUN_LIVE_DB_TESTS=true.
 */

const dns = require('dns');
const { Pool } = require('pg');

const hostCache = new Map();

function dualStackLookup(hostname, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  if (/^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-fA-F:]+$/.test(hostname)) {
    return dns.lookup(hostname, options, callback);
  }

  if (hostCache.has(hostname)) {
    const cached = hostCache.get(hostname);
    if (options && options.all) {
      return callback(null, [{ address: cached, family: 6 }]);
    }
    return callback(null, cached, 6);
  }

  dns.resolve6(hostname, (err, addrs) => {
    if (!err && addrs && addrs.length > 0) {
      hostCache.set(hostname, addrs[0]);
      if (options && options.all) {
        return callback(null, [{ address: addrs[0], family: 6 }]);
      }
      return callback(null, addrs[0], 6);
    }
    dns.lookup(hostname, options, callback);
  });
}

let poolInstance = null;

function isLiveDbEnabled() {
  const isTest = process.env.NODE_ENV === 'test' && process.env.RUN_LIVE_DB_TESTS !== 'true';
  const hasDbUrl = Boolean(
    process.env.DATABASE_URL &&
    !process.env.DATABASE_URL.includes('your-project') &&
    !process.env.DATABASE_URL.includes('placeholder')
  );
  return hasDbUrl && !isTest;
}

/**
 * Normalizes PostgreSQL connection strings so `sslmode=require`/`prefer` does not
 * get promoted to `verify-full` by pg-connection-string and override `{ rejectUnauthorized: false }`
 * unless strict verification or custom root certs are requested.
 */
function normalizePoolConnectionString(rawUrl) {
  if (!rawUrl || process.env.DATABASE_SSL === 'false' || process.env.DATABASE_SSL_STRICT === 'true') {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    const sslmode = parsed.searchParams.get('sslmode');
    if (
      (sslmode === 'require' || sslmode === 'prefer') &&
      !parsed.searchParams.has('uselibpqcompat') &&
      !parsed.searchParams.has('sslrootcert')
    ) {
      parsed.searchParams.set('uselibpqcompat', 'true');
      return parsed.toString();
    }
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

function getPool() {
  if (!isLiveDbEnabled()) {
    return null;
  }

  if (!poolInstance) {
    try {
      poolInstance = new Pool({
        connectionString: normalizePoolConnectionString(process.env.DATABASE_URL),
        ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
        max: parseInt(process.env.DB_POOL_MAX || '10', 10),
        connectionTimeoutMillis: 15000,
        idleTimeoutMillis: 10000,
        statement_timeout: 30000,
        lookup: dualStackLookup,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
      });

      poolInstance.on('error', (err) => {
        console.error('[DB POOL ERROR] Unexpected client error:', err.message);
      });
    } catch (err) {
      console.warn('[DB POOL] Initialization failed:', err.message);
      poolInstance = null;
    }
  }

  return poolInstance;
}

async function query(text, params = []) {
  const pool = getPool();
  if (!pool) {
    throw new Error('Database pool not active or running in test in-memory mode.');
  }
  return pool.query(text, params);
}

async function closePool() {
  if (poolInstance) {
    try {
      await poolInstance.end();
    } catch (err) {
      console.warn('[DB POOL] Error closing pool:', err.message);
    } finally {
      poolInstance = null;
    }
  }
}

module.exports = {
  isLiveDbEnabled,
  getPool,
  query,
  closePool,
};
