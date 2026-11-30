/**
 * DocxCheck - Authoritative Node.js / Express 5 API Server
 * Hardened with centralized configuration, request correlation, health checks,
 * safe error handling, secure OTP generation, and resource limits.
 */

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const multer = require('multer');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const { validateEnv } = require('./src/config/env');
const { requestIdMiddleware } = require('./src/middleware/requestId');
const { errorHandler } = require('./src/middleware/errorHandler');
const { notFoundHandler } = require('./src/middleware/notFoundHandler');
const { createAuthMiddleware } = require('./src/middleware/auth');
const { generateSecureOtp, hashOtp, verifyOtpHash } = require('./src/utils/security');
const { createV1Router } = require('./src/routes/v1');
const { jobQueue } = require('./src/services/jobQueue');
const { isLiveDbEnabled, getPool, closePool } = require('./src/db/pool');

// ==========================================
// 1. CONFIGURATION & STARTUP VALIDATION
// ==========================================
const config = validateEnv();
const app = express();
const authMiddleware = createAuthMiddleware(config.jwtSecret);

// Request ID tracking
app.use(requestIdMiddleware);

// Hardened CORS Configuration
const allowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  config.frontendUrl,
].filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error(`CORS blocked: Origin ${origin} not allowed`));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Request-Id'],
  credentials: true,
  maxAge: 86400,
}));
app.use(express.json({ limit: '10mb' }));

// Mount Authoritative V1 API Modular Monolith
app.use('/api/v1', createV1Router(authMiddleware, config.jwtSecret));

// Legacy Route Deprecation Headers
app.use(['/api/auth', '/api/analyze', '/api/webscan', '/api/summarize', '/api/history'], (req, res, next) => {
  res.setHeader('Deprecation', 'true');
  res.setHeader('Link', '</api/v1>; rel="successor-version"');
  next();
});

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

// Initialize AI if API key is provided
let model = null;
if (config.geminiApiKey) {
  try {
    const genAI = new GoogleGenerativeAI(config.geminiApiKey);
    model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
  } catch (err) {
    console.error('[AI] Warning: Failed to initialize Gemini model:', err.message);
  }
}

// Multer with strict 50 MB memory limit to prevent DoS heap exhaustion
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB cap
});

// Connect to MongoDB if URI is configured (skip during unit tests unless explicitly enabled)
if (config.mongodbUri && config.env !== 'test') {
  mongoose
    .connect(config.mongodbUri)
    .then(() => console.log('✅ MongoDB Connected'))
    .catch((err) => console.error('❌ MongoDB Connection Error:', err.message));
}

// ==========================================
// 2. DATABASE MODELS
// ==========================================
const UserSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  otpHash: { type: String },
  otpExpires: { type: Date },
  createdAt: { type: Date, default: Date.now },
});
const User = mongoose.model('User', UserSchema);

const HistorySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  docs: { type: String, required: true },
  score: { type: String, required: true },
  details: { type: String },
  verdict: { type: String },
  createdAt: { type: Date, default: Date.now },
});
const History = mongoose.model('History', HistorySchema);

// ==========================================
// 3. MIDDLEWARE
// ==========================================
const fileToGenerativePart = (file) => {
  return {
    inlineData: {
      data: file.buffer.toString('base64'),
      mimeType: file.mimetype,
    },
  };
};

// ==========================================
// 4. AUTHENTICATION ROUTES (SMS / OTP)
// ==========================================

// Request OTP
app.post('/api/auth/send-otp', async (req, res, next) => {
  try {
    const { phone } = req.body;
    if (!phone || typeof phone !== 'string') {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid phone number is required', requestId: req.id } });
    }

    const otp = generateSecureOtp();
    const otpHash = hashOtp(otp);
    const otpExpires = new Date(Date.now() + 10 * 60000); // 10 minutes

    await User.findOneAndUpdate(
      { phone },
      { otpHash, otpExpires },
      { upsert: true, new: true }
    );

    // Redacted log: Never log raw OTP in production
    if (config.env === 'development' || config.env === 'test') {
      console.log(`[AUTH TEST] OTP generated for ${phone} [len=${otp.length}]: ${otp}`);
    } else {
      console.log(`[AUTH] OTP generated for ${phone} [len=${otp.length}]`);
    }

    res.json({ message: 'OTP generated successfully', expiresInSeconds: 600 });
  } catch (error) {
    next(error);
  }
});

// Verify OTP & Login
app.post('/api/auth/verify-otp', async (req, res, next) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Phone and OTP are required', requestId: req.id } });
    }

    const user = await User.findOne({ phone });
    if (!user) return res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'User not found', requestId: req.id } });
    
    const isValid = verifyOtpHash(otp, user.otpHash);
    if (!isValid) return res.status(400).json({ error: { code: 'INVALID_OTP', message: 'Invalid verification code', requestId: req.id } });
    if (user.otpExpires && user.otpExpires < new Date()) {
      return res.status(400).json({ error: { code: 'EXPIRED_OTP', message: 'Verification code expired', requestId: req.id } });
    }

    // Invalidate OTP immediately
    user.otpHash = null;
    user.otpExpires = null;
    await user.save();

    const token = jwt.sign(
      { _id: user._id, phone: user.phone },
      config.jwtSecret,
      { expiresIn: '7d' }
    );
    res.json({ message: 'Login successful', token });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 5. CORE AI & DOCUMENT ROUTES
// ==========================================

// Similarity Checker Route
app.post('/api/analyze', authMiddleware, upload.fields([{ name: 'refFile' }, { name: 'tgtFile' }]), async (req, res, next) => {
  try {
    if (!model) {
      return res.status(503).json({ error: { code: 'AI_UNAVAILABLE', message: 'AI model service is not configured or unavailable.', requestId: req.id } });
    }

    const { refText, tgtText } = req.body;
    const parts = [];

    if (req.files && req.files['refFile']) parts.push(fileToGenerativePart(req.files['refFile'][0]));
    if (req.files && req.files['tgtFile']) parts.push(fileToGenerativePart(req.files['tgtFile'][0]));

    const prompt = `You are a forensic document similarity analyzer.
Analyze the similarity between the reference and target.
Reference Text: "${refText || 'See attached reference file'}"
Target Text: "${tgtText || 'See attached target file'}"
Return strictly JSON matching this schema:
{ "similarity_score": <0-100>, "matched_words": <number>, "total_words": <number>, "common_phrases": ["phrase1", "phrase2"], "exact_match_pct": <0-100>, "paraphrase_pct": <0-100>, "structural_pct": <0-100>, "ref_lang": "en", "tgt_lang": "en" }`;

    parts.push({ text: prompt });

    const result = await model.generateContent({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json' },
    });
    const analysis = JSON.parse(result.response.text());

    // Persist History
    const docNames = `${req.files && req.files['refFile'] ? req.files['refFile'][0].originalname : 'Text'} -> ${req.files && req.files['tgtFile'] ? req.files['tgtFile'][0].originalname : 'Text'}`;
    await History.create({
      userId: req.user._id,
      type: 'Similarity Check',
      docs: docNames,
      score: (analysis.similarity_score || 0).toString(),
      details: `${analysis.ref_lang || 'en'} ↔ ${analysis.tgt_lang || 'en'}`,
      verdict: analysis.similarity_score >= 80 ? 'High' : analysis.similarity_score >= 50 ? 'Moderate' : 'Low',
    });

    res.json(analysis);
  } catch (error) {
    next(error);
  }
});

// Web Scan Route
app.post('/api/webscan', authMiddleware, upload.single('document'), async (req, res, next) => {
  try {
    if (!model) {
      return res.status(503).json({ error: { code: 'AI_UNAVAILABLE', message: 'AI model service is not configured.', requestId: req.id } });
    }

    const parts = [];
    if (req.file) parts.push(fileToGenerativePart(req.file));

    const prompt = `Analyze this document. Use Google Search to find sources on the web that are highly similar to this document's content.
Return strictly JSON: { "sources": [ { "name": "Source URL/Title", "score": <0-100> } ] }`;
    parts.push({ text: prompt });

    const result = await model.generateContent({
      contents: [{ role: 'user', parts }],
      tools: [{ googleSearch: {} }],
      generationConfig: { responseMimeType: 'application/json' },
    });

    const scanResult = JSON.parse(result.response.text());

    await History.create({
      userId: req.user._id,
      type: 'Web Scan',
      docs: req.file ? req.file.originalname : 'Document',
      score: scanResult.sources?.[0]?.score?.toString() || '0',
      details: `${scanResult.sources?.length || 0} sources found`,
      verdict: (scanResult.sources?.[0]?.score >= 80) ? 'High Risk' : 'Pass',
    });

    res.json(scanResult);
  } catch (error) {
    next(error);
  }
});

// AI Summarize Route
app.post('/api/summarize', authMiddleware, upload.single('document'), async (req, res, next) => {
  try {
    if (!model) {
      return res.status(503).json({ error: { code: 'AI_UNAVAILABLE', message: 'AI model service is not configured.', requestId: req.id } });
    }

    const parts = [];
    if (req.file) parts.push(fileToGenerativePart(req.file));

    const prompt = `Provide a professional summary of the attached document/image.
Return strictly JSON: { "overview": "A brief 2-3 sentence overview", "key_points": ["Point 1", "Point 2"], "conclusion": "A concluding sentence" }`;
    parts.push({ text: prompt });

    const result = await model.generateContent({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json' },
    });
    const summary = JSON.parse(result.response.text());

    await History.create({
      userId: req.user._id,
      type: 'AI Summary',
      docs: req.file ? req.file.originalname : 'Document',
      score: '-',
      details: 'Summarized',
      verdict: 'Done',
    });

    res.json(summary);
  } catch (error) {
    next(error);
  }
});

// History Route
app.get('/api/history', authMiddleware, async (req, res, next) => {
  try {
    const history = await History.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json(history);
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 6. ERROR & NOT FOUND HANDLERS
// ==========================================
app.use(notFoundHandler);
app.use(errorHandler);

// ==========================================
// 7. START SERVER & OPTIONAL EMBEDDED WORKER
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
      await embeddedWorker.stop();
    }
    await new Promise((resolve) => httpServer.close(resolve));
    await closePool();
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect().catch(() => {});
    }
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
