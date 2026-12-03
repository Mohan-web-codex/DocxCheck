/**
 * DocxCheck - Authoritative Node.js / Express 5 API Server
 * Hardened with centralized configuration, request correlation, health checks,
 * safe error handling, PostgreSQL RLS domain API (/api/v1), and optional embedded worker.
 */

require('dotenv').config();
const zlib = require('zlib');
const express = require('express');
const cors = require('cors');

const { validateEnv } = require('./src/config/env');
const { requestIdMiddleware } = require('./src/middleware/requestId');
const { errorHandler } = require('./src/middleware/errorHandler');
const { notFoundHandler } = require('./src/middleware/notFoundHandler');
const { createAuthMiddleware } = require('./src/middleware/auth');
const { createRateLimiter } = require('./src/middleware/rateLimiter');
const { createV1Router } = require('./src/routes/v1');
const { isLiveDbEnabled, getPool, closePool } = require('./src/db/pool');

// ==========================================
// 1. CONFIGURATION & STARTUP VALIDATION
// ==========================================
const config = validateEnv();
const app = express();
app.set('trust proxy', 1);
const authMiddleware = createAuthMiddleware(config.jwtSecret);
const apiRateLimiter = createRateLimiter();

// Request ID tracking
app.use(requestIdMiddleware);

// Hardened CORS Configuration
const rawOrigins = String(process.env.FRONTEND_URL || config.frontendUrl || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const allowedOrigins = new Set([
  ...rawOrigins,
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true); // curl, healthchecks, server-to-server
    const normalized = origin.replace(/\/+$/, '');
    const isLocalDev =
      process.env.NODE_ENV !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized);

    if (allowedOrigins.has(normalized) || isLocalDev) {
      return callback(null, true);
    }
    const corsErr = new Error('Origin not allowed by CORS policy.');
    corsErr.status = 403;
    corsErr.statusCode = 403;
    corsErr.code = 'CORS_ORIGIN_DENIED';
    return callback(corsErr);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Request-Id'],
  exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
  credentials: true,
  maxAge: 86400,
}));
app.use(express.json({ limit: '10mb' }));

// Lightweight HTTP gzip compression for JSON payloads >= 1 KB; strictly never buffers/compresses SSE or attachments
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const acceptsGzip = /\bgzip\b/i.test(acceptEncoding);
  const acceptsSse = /\btext\/event-stream\b/i.test(String(req.headers.accept || ''));
  if (!acceptsGzip || acceptsSse || req.path.endsWith('/chat')) {
    return next();
  }

  const origJson = res.json.bind(res);
  res.json = function compressedJson(body) {
    const existingCt = String(res.getHeader('Content-Type') || '');
    const existingCd = String(res.getHeader('Content-Disposition') || '');
    if (
      res.headersSent ||
      res.getHeader('Content-Encoding') ||
      existingCt.includes('text/event-stream') ||
      existingCd.includes('attachment')
    ) {
      return origJson(body);
    }

    const jsonText = JSON.stringify(body);
    if (!jsonText || jsonText.length < 1024) {
      return origJson(body);
    }

    try {
      const gz = zlib.gzipSync(Buffer.from(jsonText, 'utf8'));
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', gz.length);
      return res.send(gz);
    } catch {
      return origJson(body);
    }
  };

  next();
});

// Mount Authoritative V1 API Modular Monolith with sliding-window burst rate limiting
app.use('/api/v1', apiRateLimiter, createV1Router(authMiddleware, config.jwtSecret));

// Health and Diagnostics Endpoints
app.get('/healthz', (req, res) => {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/readyz', async (req, res) => {
  const isDbConfigured = isLiveDbEnabled();

  if (isDbConfigured) {
    const pool = getPool();
    if (!pool) {
      return res.status(503).json({
        status: 'degraded',
        checks: {
          database: 'disconnected',
          mode: 'postgresql',
        },
        timestamp: new Date().toISOString(),
      });
    }

    try {
      await pool.query('SELECT 1;');
      return res.json({
        status: 'ready',
        checks: {
          database: 'connected',
          mode: 'postgresql',
        },
        timestamp: new Date().toISOString(),
      });
    } catch (dbErr) {
      return res.status(503).json({
        status: 'degraded',
        checks: {
          database: 'error',
          mode: 'postgresql',
          message: dbErr.message,
        },
        timestamp: new Date().toISOString(),
      });
    }
  }

  // When DATABASE_URL is unset (dev/test environment), report in-memory fallback
  res.json({
    status: 'ready',
    checks: {
      database: 'in-memory-fallback',
      mode: 'in-memory',
    },
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// 2. ERROR & NOT FOUND HANDLERS
// ==========================================
app.use(notFoundHandler);
app.use(errorHandler);

// ==========================================
// 3. START SERVER & OPTIONAL EMBEDDED WORKER
// ==========================================
if (require.main === module) {
  const PORT = config.port;
  const httpServer = app.listen(PORT, () => {
    console.log(`🚀 DocxCheck Backend running on port ${PORT} [env: ${config.env}]`);
  });

  let embeddedWorker = null;
  if (process.env.EMBEDDED_WORKER === 'true' && config.env !== 'test') {
    const { BackgroundWorker } = require('./worker');
    embeddedWorker = new BackgroundWorker(`embedded_${process.pid}`);
    embeddedWorker.start().catch((err) => {
      console.error('[EMBEDDED WORKER ERROR]', err.message);
    });
  }

  const shutdown = async (signal) => {
    console.log(`[SERVER] Received ${signal}. Closing server, worker, and DB pools...`);
    if (embeddedWorker) {
      await embeddedWorker.stop({ keepPoolOpen: true });
    }
    await new Promise((resolve) => httpServer.close(resolve));
    await closePool();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
