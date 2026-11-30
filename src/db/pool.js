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

const MAX_PAGE_LIMIT = 100;

function clampLimit(rawLimit, defaultLimit = 20, maxLimit = MAX_PAGE_LIMIT) {
  const parsed = parseInt(rawLimit, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return defaultLimit;
  return Math.min(parsed, maxLimit);
}

/**
 * Inserts rows in parameterized multi-row batches to avoid sequential N+1 round-trips
 * while remaining safely below PostgreSQL's 65,535 bind parameter limit.
 */
async function batchInsert(pool, { table, columns, rows, batchSize = 50, suffixSql = '' }) {
  if (!pool || !Array.isArray(rows) || rows.length === 0) return;
  const colsCount = columns.length;
  const colSql = columns.join(', ');

  for (let start = 0; start < rows.length; start += batchSize) {
    const chunk = rows.slice(start, start + batchSize);
    const params = [];
    const valueTuples = [];

    for (let rIdx = 0; rIdx < chunk.length; rIdx++) {
      const row = chunk[rIdx];
      const base = rIdx * colsCount;
      const placeholders = [];
      for (let cIdx = 0; cIdx < colsCount; cIdx++) {
        params.push(row[cIdx]);
        placeholders.push(`$${base + cIdx + 1}`);
      }
      valueTuples.push(`(${placeholders.join(',')})`);
    }

    const sql = `INSERT INTO ${table} (${colSql}) VALUES ${valueTuples.join(', ')}${suffixSql ? ` ${suffixSql}` : ''};`;
    await pool.query(sql, params);
  }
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
  MAX_PAGE_LIMIT,
  clampLimit,
  batchInsert,
  isLiveDbEnabled,
  getPool,
  query,
  closePool,
};
