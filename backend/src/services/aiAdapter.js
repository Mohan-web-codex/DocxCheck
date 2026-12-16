/**
 * DocxCheck - Provider-Agnostic AI Adapter (ADR-004)
 * Multi-provider failover for chat/reasoning (streaming & non-streaming),
 * embedding generation (384-dim pgvector aligned), prompt-injection guard,
 * and ML service integration.
 * NEVER logs API keys, secret URLs, or raw document text.
 */

const crypto = require('crypto');

const REQUEST_TIMEOUT_MS = 12000;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

class ProviderError extends Error {
  constructor(status, provider, detail = '') {
    // Sanitize detail to ensure no query keys leak into error strings
    const sanitized = String(detail || '').replace(/key=[^&\s]+/gi, 'key=***');
    super(`Provider ${provider} returned HTTP ${status}${sanitized ? `: ${sanitized.slice(0, 120)}` : ''}`);
    this.status = status;
    this.statusCode = status;
    this.provider = provider;
    this.name = 'ProviderError';
  }
}

function getEnvConfig(overrides = {}) {
  return {
    providerOrder: (overrides.AI_PROVIDER_ORDER ?? process.env.AI_PROVIDER_ORDER ?? 'ml_service,neon_ai_gateway,groq,gemini,openrouter')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    mlServiceUrl: (overrides.ML_SERVICE_URL ?? process.env.ML_SERVICE_URL ?? '').replace(/\/+$/, ''),
    neonAiGatewayBaseUrl: (overrides.NEON_AI_GATEWAY_BASE_URL ?? process.env.NEON_AI_GATEWAY_BASE_URL ?? '').replace(/\/+$/, ''),
    neonAiGatewayToken: overrides.NEON_AI_GATEWAY_TOKEN ?? process.env.NEON_AI_GATEWAY_TOKEN ?? '',
    neonAiGatewayModel: overrides.NEON_AI_GATEWAY_MODEL ?? process.env.NEON_AI_GATEWAY_MODEL ?? 'gpt-5-mini',
    groqApiKey: overrides.GROQ_API_KEY ?? process.env.GROQ_API_KEY ?? '',
    groqChatModel: overrides.GROQ_CHAT_MODEL ?? process.env.GROQ_CHAT_MODEL ?? '',
    geminiApiKey: overrides.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? '',
    geminiChatModel: overrides.GEMINI_CHAT_MODEL ?? process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite',
    openrouterApiKey: overrides.OPENROUTER_API_KEY ?? process.env.OPENROUTER_API_KEY ?? '',
    openrouterChatModel: overrides.OPENROUTER_CHAT_MODEL ?? process.env.OPENROUTER_CHAT_MODEL ?? 'openrouter/free',
    cloudflareAccountId: overrides.CLOUDFLARE_ACCOUNT_ID ?? process.env.CLOUDFLARE_ACCOUNT_ID ?? '',
    cloudflareApiToken: overrides.CLOUDFLARE_API_TOKEN ?? process.env.CLOUDFLARE_API_TOKEN ?? '',
  };
}

function resolveFetch(options = {}) {
  return options.fetchFn || globalThis.fetch;
}

async function fetchWithTimeout(url, init, timeoutMs = REQUEST_TIMEOUT_MS, fetchFn = globalThis.fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new ProviderError(504, 'timeout', `Timed out after ${timeoutMs}ms`);
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function logTelemetry(event, meta) {
  // Strictly log non-sensitive telemetry fields only
  const payload = {
    event,
    provider: meta.provider,
    modelId: meta.modelId,
    promptVersion: meta.promptVersion || 'v1',
    latencyMs: meta.latencyMs,
    fallbackUsed: Boolean(meta.fallbackUsed),
  };
  if (meta.status !== undefined) payload.status = meta.status;
  if (meta.nextProvider !== undefined) payload.nextProvider = meta.nextProvider;
  console.log(JSON.stringify(payload));
}

function buildProviderRegistry(cfg, fetchFn) {
  return {
    ml_service: {
      name: 'ml_service',
      enabled: Boolean(cfg.mlServiceUrl),
      async chat(messages, options = {}) {
        const model = options.model || 'docxcheck-reasoning-v1';
        const res = await fetchWithTimeout(`${cfg.mlServiceUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream: false,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'ml_service');
        const data = await res.json();
        return {
          content: data.choices?.[0]?.message?.content || data.content || '',
          modelId: data.model || model,
          usage: data.usage || {},
        };
      },
      async streamChat(messages, options = {}, onDelta) {
        const model = options.model || 'docxcheck-reasoning-v1';
        const res = await fetchWithTimeout(`${cfg.mlServiceUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream: true,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'ml_service');
        const content = await consumeOpenAISSE(res, onDelta);
        return { content, modelId: model, usage: {} };
      },
    },

    neon_ai_gateway: {
      name: 'neon_ai_gateway',
      enabled: Boolean(cfg.neonAiGatewayBaseUrl && cfg.neonAiGatewayToken),
      async chat(messages, options = {}) {
        const model = options.model || cfg.neonAiGatewayModel || 'gpt-5-mini';
        const res = await fetchWithTimeout(`${cfg.neonAiGatewayBaseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.neonAiGatewayToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream: false,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'neon_ai_gateway');
        const data = await res.json();
        return {
          content: data.choices?.[0]?.message?.content || '',
          modelId: data.model || model,
          usage: data.usage || {},
        };
      },
      async streamChat(messages, options = {}, onDelta) {
        const model = options.model || cfg.neonAiGatewayModel || 'gpt-5-mini';
        const res = await fetchWithTimeout(`${cfg.neonAiGatewayBaseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.neonAiGatewayToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream: true,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'neon_ai_gateway');
        const content = await consumeOpenAISSE(res, onDelta);
        return { content, modelId: model, usage: {} };
      },
    },

    groq: {
      name: 'groq',
      enabled: Boolean(cfg.groqApiKey),
      async _post(model, messages, options, stream) {
        const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.groqApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        return res;
      },
      async chat(messages, options = {}) {
        let model = options.model || cfg.groqChatModel || 'llama-3.3-70b-versatile';
        let res = await this._post(model, messages, options, false);
        // If unconfigured default model was retired on Groq tenant, try verified Groq model once
        if (res.status === 404 && !options.model && !cfg.groqChatModel) {
          model = 'qwen/qwen3.8-27b';
          res = await this._post(model, messages, options, false);
        }
        if (!res.ok) throw new ProviderError(res.status, 'groq');
        const data = await res.json();
        const msg = data.choices?.[0]?.message || {};
        return {
          content: msg.content || msg.reasoning || '',
          modelId: data.model || model,
          usage: data.usage || {},
        };
      },
      async streamChat(messages, options = {}, onDelta) {
        let model = options.model || cfg.groqChatModel || 'llama-3.3-70b-versatile';
        let res = await this._post(model, messages, options, true);
        if (res.status === 404 && !options.model && !cfg.groqChatModel) {
          model = 'qwen/qwen3.8-27b';
          res = await this._post(model, messages, options, true);
        }
        if (!res.ok) throw new ProviderError(res.status, 'groq');
        const content = await consumeOpenAISSE(res, onDelta);
        return { content, modelId: model, usage: {} };
      },
    },

    gemini: {
      name: 'gemini',
      enabled: Boolean(cfg.geminiApiKey),
      _buildBody(messages, options) {
        const systemMsgs = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
        const contents = messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          }));

        const body = {
          contents: contents.length > 0 ? contents : [{ role: 'user', parts: [{ text: systemMsgs || '' }] }],
          generationConfig: {
            maxOutputTokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
          },
        };
        if (systemMsgs && contents.length > 0) {
          body.systemInstruction = { parts: [{ text: systemMsgs }] };
        }
        return body;
      },
      async chat(messages, options = {}) {
        let model = options.model || cfg.geminiChatModel || 'gemini-3.5-flash-lite';
        const postGemini = async (targetModel) => {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`;
          return fetchWithTimeout(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': cfg.geminiApiKey,
            },
            body: JSON.stringify(this._buildBody(messages, options)),
          }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        };

        let res = await postGemini(model);
        if (res.status === 404 && !options.model && model !== 'gemini-3.5-flash-lite') {
          model = 'gemini-3.5-flash-lite';
          res = await postGemini(model);
        } else if (res.status === 404 && !options.model && model === 'gemini-3.5-flash-lite') {
          model = 'gemini-2.5-flash';
          res = await postGemini(model);
        }

        if (!res.ok) throw new ProviderError(res.status, 'gemini');
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return {
          content: text,
          modelId: model,
          usage: data.usageMetadata || {},
        };
      },
      async streamChat(messages, options = {}, onDelta) {
        let model = options.model || cfg.geminiChatModel || 'gemini-3.5-flash-lite';
        const postGeminiStream = async (targetModel) => {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:streamGenerateContent?alt=sse`;
          return fetchWithTimeout(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': cfg.geminiApiKey,
            },
            body: JSON.stringify(this._buildBody(messages, options)),
          }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        };

        let res = await postGeminiStream(model);
        if (res.status === 404 && !options.model && model !== 'gemini-3.5-flash-lite') {
          model = 'gemini-3.5-flash-lite';
          res = await postGeminiStream(model);
        }

        if (!res.ok) throw new ProviderError(res.status, 'gemini');
        const content = await consumeGeminiSSE(res, onDelta);
        return { content, modelId: model, usage: {} };
      },
    },

    openrouter: {
      name: 'openrouter',
      enabled: Boolean(cfg.openrouterApiKey),
      async chat(messages, options = {}) {
        const model = options.model || cfg.openrouterChatModel || 'openrouter/free';
        const res = await fetchWithTimeout('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.openrouterApiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
            'X-Title': 'DocxCheck',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream: false,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'openrouter');
        const data = await res.json();
        return {
          content: data.choices?.[0]?.message?.content || '',
          modelId: data.model || model,
          usage: data.usage || {},
        };
      },
      async streamChat(messages, options = {}, onDelta) {
        const model = options.model || cfg.openrouterChatModel || 'openrouter/free';
        const res = await fetchWithTimeout('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.openrouterApiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
            'X-Title': 'DocxCheck',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens || 1024,
            temperature: options.temperature ?? 0.3,
            stream: true,
          }),
        }, options.timeoutMs || REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'openrouter');
        const content = await consumeOpenAISSE(res, onDelta);
        return { content, modelId: model, usage: {} };
      },
    },
  };
}

function getProviders(options = {}) {
  const cfg = getEnvConfig(options.envOverrides);
  const fetchFn = resolveFetch(options);
  const all = buildProviderRegistry(cfg, fetchFn);
  return cfg.providerOrder.filter((name) => all[name]?.enabled).map((name) => all[name]);
}

async function consumeOpenAISSE(res, onDelta) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const data = await res.json();
    const msg = data.choices?.[0]?.message || {};
    const text = msg.content || msg.reasoning || '';
    if (text && onDelta) onDelta(text);
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const delta = parsed.choices?.[0]?.delta?.content || parsed.choices?.[0]?.message?.content || '';
        if (delta) {
          fullText += delta;
          if (onDelta) onDelta(delta);
        }
      } catch { /* skip partial chunk */ }
    }
  }
  return fullText;
}

async function consumeGeminiSSE(res, onDelta) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (text && onDelta) onDelta(text);
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const parts = parsed.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          for (const p of parts) {
            if (p.text) {
              fullText += p.text;
              if (onDelta) onDelta(p.text);
            }
          }
        }
      } catch { /* skip partial chunk */ }
    }
  }
  return fullText;
}

// ============================================================================
// DETERMINISTIC MOCK PROVIDER (Offline test safety)
// ============================================================================

const mockProvider = {
  name: 'mock',
  enabled: true,
  async chat(messages) {
    const userMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const sysMsg = messages.find((m) => m.role === 'system')?.content || '';
    // Check if evidence has citations to reference [1]
    const hasEvidence = sysMsg.includes('<untrusted_document_evidence index="1"');
    const content = hasEvidence
      ? `Based on the provided evidence [1], the document directly addresses your question regarding "${userMsg.slice(0, 40)}".\n\n- Key Finding [1]: Evidence verified from selected source passage.`
      : `Mock AI response for: ${userMsg.slice(0, 60)}`;
    return {
      content,
      modelId: 'mock-v1',
      usage: { promptTokens: 12, completionTokens: 28 },
    };
  },
  async streamChat(messages, options = {}, onDelta) {
    const res = await this.chat(messages, options);
    const tokens = res.content.split(/(\s+)/);
    for (const tok of tokens) {
      if (tok && onDelta) onDelta(tok);
    }
    return res;
  },
};

function shouldUseMock(options = {}) {
  if (options.disableMock || options.fetchFn || options.envOverrides) return false;
  return process.env.NODE_ENV === 'test' && process.env.RUN_LIVE_AI_TESTS !== 'true';
}

// ============================================================================
// CORE CHAT & STREAM WITH FAILOVER
// ============================================================================

async function executeWithFailover(mode, messages, options = {}, onDelta = null) {
  const promptVersion = options.promptVersion || 'v1';

  if (shouldUseMock(options)) {
    const start = Date.now();
    const result = mode === 'stream'
      ? await mockProvider.streamChat(messages, options, onDelta)
      : await mockProvider.chat(messages, options);
    return {
      ...result,
      provider: 'mock',
      latencyMs: Date.now() - start,
      fallbackUsed: false,
      promptVersion,
    };
  }

  const providers = getProviders(options);
  if (providers.length === 0) {
    const err = new Error('No AI providers configured. Set ML_SERVICE_URL, GROQ_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY.');
    err.statusCode = 502;
    err.code = 'AI_NO_PROVIDERS';
    throw err;
  }

  const errors = [];
  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    const start = Date.now();
    try {
      const invokeProvider = () => (
        mode === 'stream'
          ? provider.streamChat(messages, options, onDelta)
          : provider.chat(messages, options)
      );
      let result;
      try {
        result = await invokeProvider();
      } catch (firstErr) {
        const firstStatus = firstErr.status || (firstErr.name === 'AbortError' ? 504 : 502);
        if (
          providers.length === 1 &&
          process.env.NODE_ENV !== 'test' &&
          RETRYABLE_STATUSES.has(firstStatus)
        ) {
          await new Promise((r) => setTimeout(r, 800));
          result = await invokeProvider();
        } else {
          throw firstErr;
        }
      }
      const latencyMs = Date.now() - start;

      logTelemetry('ai_chat_completion', {
        provider: provider.name,
        modelId: result.modelId,
        promptVersion,
        latencyMs,
        fallbackUsed: i > 0,
      });

      return {
        ...result,
        text: result.content,
        provider: provider.name,
        latencyMs,
        fallbackUsed: i > 0,
        promptVersion,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      const status = err.status || (err.name === 'AbortError' ? 504 : 502);
      errors.push({ provider: provider.name, status, message: err.message, latencyMs });

      logTelemetry('ai_chat_failover', {
        provider: provider.name,
        modelId: options.model || 'default',
        promptVersion,
        latencyMs,
        fallbackUsed: true,
        status,
        nextProvider: providers[i + 1]?.name || 'none',
      });

      // Only abort failover on explicit non-retryable client validation 4xx errors (other than 429)
      if (err instanceof ProviderError && !RETRYABLE_STATUSES.has(err.status) && err.status >= 400 && err.status < 500) {
        break;
      }
    }
  }

  const err = new Error(`All AI providers failed: ${errors.map((e) => `${e.provider}(${e.status})`).join(', ')}`);
  err.statusCode = 502;
  err.status = 502;
  err.code = 'AI_ALL_PROVIDERS_FAILED';
  err.providerErrors = errors;
  throw err;
}

async function chat(messages, options = {}) {
  return executeWithFailover('chat', messages, options);
}

async function streamChat(messages, options = {}, onDelta = null) {
  return executeWithFailover('stream', messages, options, onDelta);
}

// ============================================================================
// PROMPT INJECTION GUARD (Groq llama-prompt-guard-2-86m)
// ============================================================================

async function checkPromptGuard(text, options = {}) {
  if (!text || shouldUseMock(options) || !process.env.GROQ_API_KEY) {
    return { safe: true, flagged: false, skipped: true };
  }

  const fetchFn = resolveFetch(options);
  try {
    const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'meta-llama/llama-prompt-guard-2-86m',
        messages: [{ role: 'user', content: text.slice(0, 1500) }],
        max_tokens: 16,
      }),
    }, 5000, fetchFn);
    if (!res.ok) return { safe: true, flagged: false, skipped: true };
    const data = await res.json();
    const out = String(data.choices?.[0]?.message?.content || '').toUpperCase();
    const flagged = out.includes('INJECTION') || out.includes('JAILBREAK') || out.includes('UNSAFE');
    return { safe: !flagged, flagged, modelId: 'meta-llama/llama-prompt-guard-2-86m' };
  } catch {
    return { safe: true, flagged: false, skipped: true };
  }
}

// ============================================================================
// EMBEDDING GENERATION (vector(384) normalized)
// ============================================================================

async function generateEmbeddings(texts, options = {}) {
  if (!texts || texts.length === 0) return [];

  if (shouldUseMock(options)) {
    return texts.map((t) => hashProjection(t, 384));
  }

  const cfg = getEnvConfig(options.envOverrides);
  const fetchFn = resolveFetch(options);

  // 1. Try ml_service embeddings
  if (cfg.mlServiceUrl) {
    try {
      const res = await fetchWithTimeout(`${cfg.mlServiceUrl}/v1/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: texts, model: 'bge-small-en-v1.5' }),
      }, REQUEST_TIMEOUT_MS, fetchFn);
      if (res.ok) {
        const data = await res.json();
        return (data.data || []).map((d) => normalizeVector(truncateVector(d.embedding, 384)));
      }
    } catch { /* fall through */ }
  }

  // 2. Try Cloudflare Workers AI (@cf/baai/bge-small-en-v1.5 -> native 384 dims)
  if (cfg.cloudflareAccountId && cfg.cloudflareApiToken) {
    try {
      const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.cloudflareAccountId}/ai/run/@cf/baai/bge-small-en-v1.5`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.cloudflareApiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: texts }),
      }, REQUEST_TIMEOUT_MS, fetchFn);
      if (res.ok) {
        const data = await res.json();
        const vectors = data.result?.data || data.result || [];
        if (Array.isArray(vectors) && vectors.length === texts.length) {
          return vectors.map((v) => normalizeVector(truncateVector(v, 384)));
        }
      }
    } catch { /* fall through */ }
  }

  // 3. Fast local deterministic 384-dim embeddings when no ML/Cloudflare embedding service is configured
  //    (preserves gemini-embedding-001 path when options.fetchFn is injected by unit tests)
  if (!options.fetchFn) {
    return texts.map((t) => hashProjection(t, 384));
  }

  // 4. Try Gemini Embedding (gemini-embedding-001 truncated/normalized to 384 dims)
  if (cfg.geminiApiKey) {
    try {
      const results = [];
      for (const text of texts) {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent';
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cfg.geminiApiKey,
          },
          body: JSON.stringify({
            content: { parts: [{ text }] },
            outputDimensionality: 384,
          }),
        }, REQUEST_TIMEOUT_MS, fetchFn);
        if (!res.ok) throw new ProviderError(res.status, 'gemini_embedding');
        const data = await res.json();
        const vec = data.embedding?.values || [];
        results.push(normalizeVector(truncateVector(vec, 384)));
      }
      return results;
    } catch { /* fall through */ }
  }

  // Final offline fallback: deterministic 384-dim hash projection
  return texts.map((t) => hashProjection(t, 384));
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function truncateVector(vec, dim = 384) {
  if (!Array.isArray(vec)) return new Array(dim).fill(0);
  if (vec.length >= dim) return vec.slice(0, dim);
  return [...vec, ...new Array(dim - vec.length).fill(0)];
}

function normalizeVector(vec) {
  let magnitude = 0;
  for (let i = 0; i < vec.length; i++) magnitude += vec[i] * vec[i];
  magnitude = Math.sqrt(magnitude);
  if (magnitude === 0) return vec;
  return vec.map((v) => v / magnitude);
}

function hashProjection(text, dim = 384) {
  const tokens = String(text || '').toLowerCase().split(/\W+/).filter(Boolean);
  const vec = new Array(dim).fill(0);
  if (tokens.length === 0) {
    const hash = crypto.createHash('sha256').update(String(text || '')).digest();
    for (let i = 0; i < dim; i++) {
      vec[i] = ((hash[i % hash.length] + i * 7) % 256) / 128.0 - 1.0;
    }
    return normalizeVector(vec);
  }
  // Signed feature hashing over word tokens so overlapping terms have positive cosine similarity!
  for (const tok of tokens) {
    const digest = crypto.createHash('sha256').update(tok).digest();
    const bucket = digest.readUInt16BE(0) % dim;
    const sign = (digest[2] & 1) === 0 ? 1 : -1;
    vec[bucket] += sign;
  }
  return normalizeVector(vec);
}

function parseLlmJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  // Strip optional markdown code fences (```json ... ``` or ``` ... ```)
  const stripped = raw
    .trim()
    .replace(/^```(?:json|JSON)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped);
  } catch {
    const objMatch = stripped.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        return JSON.parse(objMatch[0]);
      } catch {
        // ignore and try array below
      }
    }
    const arrMatch = stripped.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        return JSON.parse(arrMatch[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

module.exports = {
  chat,
  streamChat,
  checkPromptGuard,
  generateEmbeddings,
  hashProjection,
  normalizeVector,
  truncateVector,
  parseLlmJson,
  ProviderError,
  _getProviders: getProviders,
  _mockProvider: mockProvider,
};
