/**
 * DocxCheck - AI Adapter Unit Tests (ADR-004)
 * Tests ordered multi-provider failover (429/503/timeout), missing-key skipping,
 * HTTP 502 error on total failure, telemetry redaction, streaming, and 384-dim embeddings.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const aiAdapter = require('../src/services/aiAdapter');

describe('AI Adapter Multi-Provider Failover & Embeddings Suite', () => {
  it('uses deterministic mock provider in test mode by default (zero external calls)', async () => {
    const result = await aiAdapter.chat([
      { role: 'user', content: 'Summarize key findings' },
    ], { promptVersion: 'ask_doc_v2' });

    assert.equal(result.provider, 'mock');
    assert.equal(result.fallbackUsed, false);
    assert.equal(result.promptVersion, 'ask_doc_v2');
    assert.ok(result.content.includes('Mock AI response'));
  });

  it('skips providers with empty env keys/URLs cleanly', async () => {
    const calledUrls = [];
    const mockFetch = async (url) => {
      calledUrls.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Answer from Gemini directly' }] } }],
        }),
      };
    };

    const result = await aiAdapter.chat(
      [{ role: 'user', content: 'Explain methodology' }],
      {
        fetchFn: mockFetch,
        envOverrides: {
          AI_PROVIDER_ORDER: 'ml_service,groq,gemini,openrouter',
          ML_SERVICE_URL: '',
          GROQ_API_KEY: '',
          GEMINI_API_KEY: 'fake_gemini_secret_test_key',
          OPENROUTER_API_KEY: '',
        },
      }
    );

    assert.equal(calledUrls.length, 1);
    assert.ok(calledUrls[0].includes('generativelanguage.googleapis.com'));
    assert.equal(result.provider, 'gemini');
    assert.equal(result.fallbackUsed, false);
    assert.equal(result.content, 'Answer from Gemini directly');
  });

  it('automatically fails over when Groq returns HTTP 429 to Gemini and succeeds', async () => {
    const callOrder = [];
    const loggedLines = [];
    const origLog = console.log;
    const origWarn = console.warn;
    console.log = (msg) => loggedLines.push(String(msg));
    console.warn = (msg) => loggedLines.push(String(msg));

    const secretGroqKey = 'gsk_super_secret_should_never_log_12345';
    const secretGeminiKey = 'AIza_super_secret_should_never_log_98765';
    const rawDocContent = 'TOP SECRET PRIVATE CONTRACT TEXT THAT MUST NOT BE LOGGED';

    try {
      const mockFetch = async (url) => {
        if (url.includes('api.groq.com')) {
          callOrder.push('groq');
          return { ok: false, status: 429, json: async () => ({ error: 'rate limited' }) };
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          callOrder.push('gemini');
          return {
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [{ content: { parts: [{ text: 'Verified answer via Gemini failover' }] } }],
              usageMetadata: { promptTokenCount: 25, candidatesTokenCount: 15 },
            }),
          };
        }
        throw new Error(`Unexpected URL ${url}`);
      };

      const result = await aiAdapter.chat(
        [{ role: 'user', content: rawDocContent }],
        {
          promptVersion: 'ask_doc_v1',
          fetchFn: mockFetch,
          envOverrides: {
            AI_PROVIDER_ORDER: 'ml_service,groq,gemini,openrouter',
            ML_SERVICE_URL: '',
            GROQ_API_KEY: secretGroqKey,
            GEMINI_API_KEY: secretGeminiKey,
            OPENROUTER_API_KEY: 'sk-or-test',
          },
        }
      );

      assert.deepEqual(callOrder, ['groq', 'gemini']);
      assert.equal(result.provider, 'gemini');
      assert.equal(result.fallbackUsed, true);
      assert.equal(result.promptVersion, 'ask_doc_v1');
      assert.equal(result.content, 'Verified answer via Gemini failover');

      // Telemetry validation: must record metadata cleanly & NEVER leak keys or raw text
      const allLogs = loggedLines.join('\n');
      assert.ok(allLogs.includes('"provider":"gemini"'));
      assert.ok(allLogs.includes('"fallbackUsed":true'));
      assert.ok(!allLogs.includes(secretGroqKey), 'Groq API key must NEVER appear in logs');
      assert.ok(!allLogs.includes(secretGeminiKey), 'Gemini API key must NEVER appear in logs');
      assert.ok(!allLogs.includes(rawDocContent), 'Raw document text must NEVER appear in logs');
    } finally {
      console.log = origLog;
      console.warn = origWarn;
    }
  });

  it('throws safe HTTP 502 error when all configured providers fail (429/503/timeout)', async () => {
    const callOrder = [];
    const mockFetch = async (url) => {
      if (url.includes('localhost:8001')) {
        callOrder.push('ml_service');
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }
      if (url.includes('api.groq.com')) {
        callOrder.push('groq');
        return { ok: false, status: 503 };
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        callOrder.push('gemini');
        return { ok: false, status: 429 };
      }
      if (url.includes('openrouter.ai')) {
        callOrder.push('openrouter');
        return { ok: false, status: 502 };
      }
      throw new Error('Unexpected provider');
    };

    await assert.rejects(
      () => aiAdapter.chat([{ role: 'user', content: 'Hello' }], {
        fetchFn: mockFetch,
        envOverrides: {
          AI_PROVIDER_ORDER: 'ml_service,groq,gemini,openrouter',
          ML_SERVICE_URL: 'http://localhost:8001',
          GROQ_API_KEY: 'gsk_test',
          GEMINI_API_KEY: 'AIza_test_key_redacted',
          OPENROUTER_API_KEY: 'sk-or-test',
        },
      }),
      (err) => {
        assert.equal(err.statusCode, 502);
        assert.equal(err.code, 'AI_ALL_PROVIDERS_FAILED');
        assert.ok(!err.message.includes('AIza_test_key_redacted'));
        return true;
      }
    );

    assert.deepEqual(callOrder, ['ml_service', 'groq', 'gemini', 'openrouter']);
  });

  it('streamChat supports SSE streaming and token callbacks with failover', async () => {
    const deltas = [];
    const sseBody = new ReadableStream({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n'));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"World"}}]}\n\n'));
        controller.enqueue(enc.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    const mockFetch = async (url) => {
      if (url.includes('api.groq.com')) {
        return { ok: false, status: 429 };
      }
      if (url.includes('openrouter.ai')) {
        return { ok: true, status: 200, body: sseBody };
      }
      throw new Error(`Unexpected ${url}`);
    };

    const res = await aiAdapter.streamChat(
      [{ role: 'user', content: 'Hi' }],
      {
        fetchFn: mockFetch,
        envOverrides: {
          AI_PROVIDER_ORDER: 'groq,openrouter',
          GROQ_API_KEY: 'gsk_test',
          OPENROUTER_API_KEY: 'sk-or-test',
        },
      },
      (d) => deltas.push(d)
    );

    assert.equal(res.provider, 'openrouter');
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.content, 'Hello World');
    assert.deepEqual(deltas, ['Hello ', 'World']);
  });

  it('generates normalized 384-dim embeddings via Cloudflare or Gemini truncated/normalized', async () => {
    // 1. Offline deterministic 384-dim unit vectors
    const offline = await aiAdapter.generateEmbeddings(['quantum computing qubits', 'quantum computing qubits']);
    assert.equal(offline.length, 2);
    assert.equal(offline[0].length, 384);
    assert.deepEqual(offline[0], offline[1]);
    const normOffline = Math.sqrt(offline[0].reduce((s, v) => s + v * v, 0));
    assert.ok(Math.abs(normOffline - 1) < 0.01);

    // 2. Gemini 768-dim embedding automatically truncated & normalized to 384 dims
    const raw768 = Array.from({ length: 768 }, (_, idx) => (idx % 2 === 0 ? 2 : -1));
    const geminiMockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ embedding: { values: raw768 } }),
    });

    const gemVecs = await aiAdapter.generateEmbeddings(['document chunk'], {
      fetchFn: geminiMockFetch,
      envOverrides: {
        ML_SERVICE_URL: '',
        CLOUDFLARE_ACCOUNT_ID: '',
        CLOUDFLARE_API_TOKEN: '',
        GEMINI_API_KEY: 'AIza_test',
      },
    });
    assert.equal(gemVecs[0].length, 384);
    const normGem = Math.sqrt(gemVecs[0].reduce((s, v) => s + v * v, 0));
    assert.ok(Math.abs(normGem - 1) < 0.01);
  });
});
