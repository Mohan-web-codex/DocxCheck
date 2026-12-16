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
      return callback(null, cached.allList || [{ address: cached.address, family: cached.family }]);
    }
    return callback(null, cached.address, cached.family);
  }

  const resolveOnce = (attempt) => {
    // Request all records so direct IPv4 is always prioritized over NAT64 (64:ff9b::)
    const lookupOpts =
      options && (options.family === 4 || options.family === 6)
        ? { family: options.family, all: true }
        : { all: true };
    dns.lookup(hostname, lookupOpts, (err, records) => {
      if (!err && Array.isArray(records) && records.length > 0) {
        const sorted = [...records].sort((a, b) => (a.family === 4 ? -1 : 1) - (b.family === 4 ? -1 : 1));
        const primary = sorted[0];
        hostCache.set(hostname, {
          address: primary.address,
          family: primary.family,
          allList: sorted,
          cachedAt: Date.now(),
        });
        if (options && options.all) {
          return callback(null, sorted);
        }
        return callback(null, primary.address, primary.family);
      }

      if (attempt < 3) {
        return setTimeout(() => resolveOnce(attempt + 1), attempt * 200);
      }

      // Fall back to last known good address on transient DNS outage
      if (cached) {
        if (options && options.all) {
          return callback(null, cached.allList || [{ address: cached.address, family: cached.family }]);
        }
        return callback(null, cached.address, cached.family);
      }

      if (err && err.code === 'ENOTFOUND' && process.env.NODE_ENV !== 'test') {
        const resolver = new dns.Resolver();
        resolver.setServers(['8.8.8.8', '1.1.1.1']);
        return resolver.resolve4(hostname, (rErr, addresses) => {
          if (!rErr && Array.isArray(addresses) && addresses.length > 0) {
            const records = addresses.map((address) => ({ address, family: 4 }));
            hostCache.set(hostname, {
              address: records[0].address,
              family: 4,
              allList: records,
              cachedAt: Date.now(),
            });
            if (options && options.all) {
              return callback(null, records);
            }
            return callback(null, records[0].address, 4);
          }
          return callback(err, null, undefined);
        });
      }

      return callback(err, null, undefined);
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
    parsed.searchParams.delete('channel_binding');
    const sslmode = parsed.searchParams.get('sslmode');
    if (
      (sslmode === 'require' || sslmode === 'prefer') &&
      !parsed.searchParams.has('uselibpqcompat') &&
      !parsed.searchParams.has('sslrootcert')
    ) {
      parsed.searchParams.set('uselibpqcompat', 'true');
      return parsed.toString();
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

function isTransientDbError(err) {
  const msg = String(err?.message || '');
  return (
    err?.code === 'ECONNRESET' ||
    err?.code === 'EPIPE' ||
    err?.code === 'ETIMEDOUT' ||
    err?.code === 'ENOTFOUND' ||
    err?.code === 'EAI_AGAIN' ||
    err?.code === '57P01' ||
    /Connection terminated|timeout exceeded when trying to connect/i.test(msg)
  );
}

async function withDbRetry(fn) {
  const backoffs = [300, 800, 1500];
  for (let attempt = 0; attempt <= backoffs.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt < backoffs.length && isTransientDbError(err)) {
        await new Promise((r) => setTimeout(r, backoffs[attempt]));
        continue;
      }
      throw err;
    }
  }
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
        max: parseInt(process.env.DB_POOL_MAX || (process.env.NODE_ENV === 'test' ? '3' : '5'), 10),
        connectionTimeoutMillis: 20000,
        idleTimeoutMillis: 10000,
        statement_timeout: 30000,
        stream: createLookupSocket,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
      });

      const baseQuery = poolInstance.query.bind(poolInstance);
      poolInstance.query = (...args) => withDbRetry(() => baseQuery(...args));

      const baseConnect = poolInstance.connect.bind(poolInstance);
      poolInstance.connect = (...args) => withDbRetry(() => baseConnect(...args));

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
