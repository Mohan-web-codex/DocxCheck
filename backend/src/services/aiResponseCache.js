/**
 * DocxCheck - In-Memory LRU/TTL AI Response Cache
 * Caches deterministic & LLM responses keyed by sha256(workspaceId + docIds + normalizedPrompt + mode)
 * so repeated queries, re-renders, or duplicate runs return immediately with 0 AI API calls.
 */

const crypto = require('crypto');

const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 30 * 60 * 1000; // 30 minutes

class AiResponseCache {
  constructor({ maxEntries = DEFAULT_MAX_ENTRIES, ttlMs = DEFAULT_TTL_MS } = {}) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.cache = new Map();
  }

  /**
   * Builds a deterministic SHA-256 cache key scoped to workspaceId, documentIds, prompt, and mode.
   */
  buildKey({ workspaceId = '', docIds = [], prompt = '', mode = '' } = {}) {
    const sortedDocs = Array.isArray(docIds) ? [...docIds].map(String).sort().join(',') : String(docIds || '');
    const normalizedPrompt = String(prompt || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const raw = `${String(workspaceId)}|${sortedDocs}|${normalizedPrompt}|${String(mode)}`;
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  get(key) {
    if (!key) return null;
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    if (!key) return;
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  clear() {
    this.cache.clear();
  }
}

const aiResponseCache = new AiResponseCache();

module.exports = {
  AiResponseCache,
  aiResponseCache,
};
