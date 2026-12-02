/**
 * DocxCheck - Shared PostgreSQL Pool Provider
 * Manages connection pooling to Supabase PostgreSQL with SSL support.
 * Automatically falls back to in-memory mode during unit tests unless RUN_LIVE_DB_TESTS=true.
 */

const dns = require('dns');
const net = require('net');
const { Pool } = require('pg');

const HOST_CACHE_TTL_MS = 5 * 60 * 1000;
const hostCache = new Map();

function dualStackLookup(hostname, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  if (/^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-fA-F:]+$/.test(hostname)) {
    return dns.lookup(hostname, options, callback);
  }

  const cached = hostCache.get(hostname);
  if (cached && (Date.now() - cached.cachedAt) < HOST_CACHE_TTL_MS) {
    if (options && options.all) {
      return callback(null, [{ address: cached.address, family: cached.family }]);
    }
    return callback(null, cached.address, cached.family);
  }

  const resolveOnce = (attempt) => {
    dns.lookup(hostname, options, (err, address, family) => {
      if (!err && address) {
        if (Array.isArray(address) && address.length > 0) {
          hostCache.set(hostname, { address: address[0].address, family: address[0].family, cachedAt: Date.now() });
        } else if (typeof address === 'string') {
          hostCache.set(hostname, { address, family: family || 4, cachedAt: Date.now() });
        }
        return callback(null, address, family);
      }

      if (attempt < 3) {
        return setTimeout(() => resolveOnce(attempt + 1), attempt * 200);
      }

      // Fall back to last known good address on transient DNS outage
      if (cached) {
        if (options && options.all) {
          return callback(null, [{ address: cached.address, family: cached.family }]);
        }
        return callback(null, cached.address, cached.family);
      }

      return callback(err, address, family);
    });
  };

  resolveOnce(1);
}

/**
 * Wraps net.Socket so pg's `this.stream.connect(port, host)` honors `dualStackLookup`
 * (pg's built-in Connection passes positional args and ignores PoolConfig.lookup).
 */
function createLookupSocket() {
  const socket = new net.Socket();
  const baseConnect = socket.connect.bind(socket);
  socket.connect = function connectWithLookup(portOrOptions, hostOrCb, cb) {
    if (typeof portOrOptions === 'number' || typeof portOrOptions === 'string') {
      const port = Number(portOrOptions);
      if (typeof hostOrCb === 'string' && !Number.isNaN(port)) {
        return baseConnect({ port, host: hostOrCb, lookup: dualStackLookup }, cb);
      }
    }
    return baseConnect(portOrOptions, hostOrCb, cb);
  };
  return socket;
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
        stream: createLookupSocket,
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
