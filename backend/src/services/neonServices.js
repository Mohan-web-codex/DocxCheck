const crypto = require('crypto');
const { isLiveDbEnabled } = require('../db/pool');
const { storageService } = require('./storageService');

function getNeonFunctionUrl(functionName = 'hello') {
  const branchId = String(process.env.NEON_BRANCH_ID || '').trim();
  const suffix = String(process.env.NEON_FUNCTION_HOST_SUFFIX || '').trim().replace(/^\.+/, '');
  if (!branchId || !suffix) {
    return null;
  }
  const safeName = String(functionName || 'hello')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  if (!safeName) return null;
  return `https://${branchId}-${safeName}.${suffix}/`;
}

async function invokeNeonFunction(functionName = 'hello', options = {}) {
  const url = getNeonFunctionUrl(functionName);
  if (!url) {
    return {
      ok: false,
      configured: false,
      error: 'NEON_BRANCH_ID or NEON_FUNCTION_HOST_SUFFIX is not configured'
    };
  }

  const controller = new AbortController();
  const timeoutMs = Number(options.timeoutMs || 10000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.body,
      signal: controller.signal
    });
    const text = await response.text();
    return {
      ok: response.ok,
      configured: true,
      status: response.status,
      url,
      body: text
    };
  } catch (error) {
    return {
      ok: false,
      configured: true,
      url,
      error: error.message
    };
  } finally {
    clearTimeout(timer);
  }
}

function createRealtimeConfig() {
  const url = String(process.env.NEON_REALTIME_URL || '').trim();
  const secret = String(process.env.NEON_REALTIME_SECRET || '').trim();
  return {
    configured: Boolean(url && secret),
    url: url || null,
    hasSecret: Boolean(secret)
  };
}

function signRealtimeChannelToken(channel, ttlSeconds = 300) {
  const { configured, url } = createRealtimeConfig();
  const secret = String(process.env.NEON_REALTIME_SECRET || '').trim();
  if (!configured || !secret) {
    return null;
  }

  const exp = Math.floor(Date.now() / 1000) + Math.max(30, Number(ttlSeconds || 300));
  const payload = JSON.stringify({
    channel: String(channel || 'workspace:default'),
    exp
  });
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  return {
    url,
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(exp * 1000).toISOString()
  };
}

function getNeonDiagnostics() {
  const aiGatewayBaseUrl = String(process.env.NEON_AI_GATEWAY_BASE_URL || '').trim();
  const aiGatewayToken = String(process.env.NEON_AI_GATEWAY_TOKEN || '').trim();
  const functionUrl = getNeonFunctionUrl('hello');
  const realtime = createRealtimeConfig();
  const storageCapabilities =
    typeof storageService.getCapabilities === 'function' ? storageService.getCapabilities() : {};

  return {
    branch: process.env.NEON_BRANCH || null,
    branchId: process.env.NEON_BRANCH_ID || null,
    postgres: {
      configured: isLiveDbEnabled(),
      pooled: Boolean(process.env.DATABASE_URL),
      unpooled: Boolean(process.env.DATABASE_URL_UNPOOLED)
    },
    aiGateway: {
      configured: Boolean(aiGatewayBaseUrl && aiGatewayToken),
      baseUrl: aiGatewayBaseUrl || null,
      model: process.env.NEON_AI_GATEWAY_MODEL || 'openai/gpt-4o-mini'
    },
    objectStorage: {
      configured: Boolean(
        process.env.AWS_ENDPOINT_URL_S3 &&
          process.env.AWS_ACCESS_KEY_ID &&
          process.env.AWS_SECRET_ACCESS_KEY
      ),
      provider: storageCapabilities.provider || null,
      bucket: process.env.NEON_STORAGE_BUCKET || 'uploads',
      region: process.env.AWS_REGION || null,
      endpoint: process.env.AWS_ENDPOINT_URL_S3 || null
    },
    functions: {
      configured: Boolean(functionUrl),
      helloUrl: functionUrl
    },
    realtime: {
      configured: realtime.configured,
      url: realtime.url,
      hasSecret: realtime.hasSecret
    }
  };
}

module.exports = {
  getNeonFunctionUrl,
  invokeNeonFunction,
  createRealtimeConfig,
  signRealtimeChannelToken,
  getNeonDiagnostics
};
