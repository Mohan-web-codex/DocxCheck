/**
 * DocxCheck - Centralized Quota Engine
 * Concurrency-safe quota enforcement for both Guest and Registered accounts.
 * Enforces rolling 24-hour windows, file size limits, page counts, and Ask Doc feature budgets.
 * Supports atomic reservation & release on upstream provider failure (HTTP 502).
 */

const { getPool, isLiveDbEnabled } = require('../db/pool');

const DEFAULT_GUEST_POLICY = {
  tier: 'guest',
  dailyUploadsLimit: 3,
  maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB
  maxPagesPerDoc: 40,
  dailyPagesLimit: 60,
  maxConcurrentJobs: 1,
  dailyChatLimit: 5,
  dailySourceTraceLimit: 2,
  dailyAiSignalsLimit: 2,
  dailyComparisonLimit: 2,
  maxDocsPerComparison: 2,
  dailyTranslationLimit: 1,
  maxPagesPerTranslation: 10,
  dailySummaryLimit: 2,
  maxDocsPerSummary: 2,
  dailyConversionLimit: 3,
  dailyExcelLimit: 2,
  dailyReportLimit: 3,
  retentionHours: 24,
};

const DEFAULT_REGISTERED_POLICY = {
  tier: 'registered_free',
  dailyUploadsLimit: 20,
  maxFileSizeBytes: 50 * 1024 * 1024, // 50 MB
  maxPagesPerDoc: 200,
  dailyPagesLimit: 500,
  maxConcurrentJobs: 3,
  dailyChatLimit: 100,
  dailySourceTraceLimit: 25,
  dailyAiSignalsLimit: 25,
  dailyComparisonLimit: parseInt(process.env.REGISTERED_DAILY_COMPARISON_LIMIT || '25', 10),
  maxDocsPerComparison: parseInt(process.env.REGISTERED_MAX_DOCS_PER_COMPARISON || '100', 10),
  dailyTranslationLimit: parseInt(process.env.REGISTERED_DAILY_TRANSLATION_LIMIT || '20', 10),
  maxPagesPerTranslation: 50,
  dailySummaryLimit: parseInt(process.env.REGISTERED_DAILY_SUMMARY_LIMIT || '30', 10),
  maxDocsPerSummary: parseInt(process.env.REGISTERED_MAX_DOCS_PER_SUMMARY || '100', 10),
  dailyConversionLimit: 50,
  dailyExcelLimit: 30,
  dailyReportLimit: 50,
  retentionHours: 0, // indefinite
};

// Normalize aliases cleanly to canonical counter keys
function normalizeMetric(metricName) {
  switch (metricName) {
    case 'chats':
    case 'ai_chat_messages':
      return 'ai_chat_messages';
    case 'source_traces':
    case 'source_trace_runs':
      return 'source_trace_runs';
    case 'ai_signals':
    case 'ai_signal_scans':
      return 'ai_signal_scans';
    case 'conversions':
    case 'conversion_jobs':
      return 'conversions';
    case 'excel':
    case 'excel_analyses':
    case 'spreadsheet_analyses':
      return 'excel_analyses';
    case 'reports':
    case 'evidence_reports':
      return 'evidence_reports';
    default:
      return metricName;
  }
}

class QuotaEngine {
  constructor(dbClient = null) {
    this.db = dbClient;
    this.memoryCounters = new Map();
  }

  getPolicyForTier(tier = 'guest') {
    if (tier === 'registered_free' || tier === 'pro' || tier === 'enterprise') {
      return DEFAULT_REGISTERED_POLICY;
    }
    return DEFAULT_GUEST_POLICY;
  }

  /**
   * Validates comparison document-count and mode permissions per tier.
   * Rejects guest multi-document modes (one_to_many / many_to_one / many_to_many or >2 docs)
   * with HTTP 403 TIER_LIMIT_EXCEEDED and upgradePrompt: true.
   */
  enforceComparisonScope(tier = 'guest', { mode = 'one_to_one', docCount = 2 } = {}) {
    const policy = this.getPolicyForTier(tier);
    const isGuest = policy.tier === 'guest';
    const maxDocs = policy.maxDocsPerComparison || (isGuest ? 2 : 100);
    const multiDocModes = new Set(['one_to_many', 'many_to_one', 'many_to_many']);

    if (isGuest && (multiDocModes.has(mode) || docCount > maxDocs)) {
      const error = new Error(
        `Guest tier supports up to ${maxDocs} documents (1:1 or version_diff comparisons). Sign in or link your email to run ${mode} comparisons across up to 100 documents.`
      );
      error.code = 'TIER_LIMIT_EXCEEDED';
      error.statusCode = 403;
      error.limit = maxDocs;
      error.upgradeRequired = true;
      error.upgradePrompt = true;
      throw error;
    }

    if (docCount > maxDocs) {
      const error = new Error(
        `Comparison document count (${docCount}) exceeds maximum project comparison limit (${maxDocs}).`
      );
      error.code = 'TIER_LIMIT_EXCEEDED';
      error.statusCode = 403;
      error.limit = maxDocs;
      error.upgradeRequired = false;
      error.upgradePrompt = false;
      throw error;
    }

    return { allowed: true, maxDocs };
  }

  /**
   * Validates document count allowed in multi-document summaries per tier.
   * Rejects >2 docs for guest accounts with HTTP 403 TIER_LIMIT_EXCEEDED and upgradePrompt: true.
   */
  enforceSummaryScope(tier = 'guest', { docCount = 1 } = {}) {
    const policy = this.getPolicyForTier(tier);
    const isGuest = policy.tier === 'guest';
    const maxDocs = policy.maxDocsPerSummary || (isGuest ? 2 : 100);

    if (docCount > maxDocs) {
      const error = new Error(
        isGuest
          ? `Guest tier supports up to ${maxDocs} documents per summary. Sign in or link your email to summarize up to 100 documents together.`
          : `Selected documents (${docCount}) exceeds maximum summary scope (${maxDocs}).`
      );
      error.code = 'TIER_LIMIT_EXCEEDED';
      error.statusCode = 403;
      error.limit = maxDocs;
      error.upgradeRequired = isGuest;
      error.upgradePrompt = isGuest;
      throw error;
    }

    return { allowed: true, maxDocs };
  }

  /**
   * Evaluates & atomically reserves quota before work executes.
   * Throws a structured 413 / 422 / 429 error if exceeded.
   */
  async enforceQuota(userId, tier, metricName, increment = 1, options = {}) {
    const policy = this.getPolicyForTier(tier);
    const canonicalMetric = normalizeMetric(metricName);
    const limit = this.getLimitForMetric(policy, canonicalMetric);

    if (metricName === 'fileSize' && options.fileSizeBytes) {
      if (options.fileSizeBytes > policy.maxFileSizeBytes) {
        const error = new Error(`File size ${Math.round(options.fileSizeBytes / (1024 * 1024))} MB exceeds the ${tier} maximum limit of ${Math.round(policy.maxFileSizeBytes / (1024 * 1024))} MB.`);
        error.code = 'FILE_SIZE_LIMIT_EXCEEDED';
        error.statusCode = 413;
        error.upgradeRequired = (tier === 'guest');
        throw error;
      }
      return { allowed: true };
    }

    if (metricName === 'pagesPerDoc' && options.pageCount) {
      if (options.pageCount > policy.maxPagesPerDoc) {
        const error = new Error(`Document page count (${options.pageCount}) exceeds the ${tier} maximum limit of ${policy.maxPagesPerDoc} pages.`);
        error.code = 'PAGE_LIMIT_EXCEEDED';
        error.statusCode = 422;
        error.upgradeRequired = (tier === 'guest');
        throw error;
      }
      return { allowed: true };
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        try {
          const res = await pool.query(
            'SELECT check_and_increment_quota($1, $2, $3, $4) as result;',
            [userId, canonicalMetric, increment, limit]
          );
          const result = res.rows[0]?.result;

          if (result && !result.allowed) {
            const resetAt = result.reset_at || new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString();
            const error = new Error(`Daily quota reached for ${canonicalMetric} (${result.current_count}/${limit}).`);
            error.code = tier === 'guest' ? 'GUEST_QUOTA_EXCEEDED' : 'ACCOUNT_QUOTA_EXCEEDED';
            error.resource = canonicalMetric;
            error.statusCode = 429;
            error.upgradeRequired = (tier === 'guest');
            error.upgradePrompt = (tier === 'guest');
            error.current = result.current_count;
            error.used = result.current_count;
            error.limit = limit;
            error.resetAt = resetAt;
            throw error;
          }

          if (result && result.allowed) {
            return {
              allowed: true,
              resource: canonicalMetric,
              currentCount: result.current_count,
              limit,
              remaining: Math.max(0, limit - result.current_count),
              resetAt: result.reset_at || new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(),
            };
          }
        } catch (dbErr) {
          if (dbErr.statusCode === 429 || dbErr.code === 'GUEST_QUOTA_EXCEEDED' || dbErr.code === 'ACCOUNT_QUOTA_EXCEEDED') {
            throw dbErr;
          }
          console.error('[QuotaEngine] DB check_and_increment_quota error, falling back to memory:', dbErr.message);
        }
      }
    }

    // In-memory atomic fallback
    const today = new Date().toISOString().slice(0, 10);
    const counterKey = `${userId}:${canonicalMetric}:${today}`;
    const current = this.memoryCounters.get(counterKey) || 0;

    if (current + increment > limit) {
      const resetAt = new Date();
      resetAt.setUTCHours(24, 0, 0, 0);

      const error = new Error(`Daily quota reached for ${canonicalMetric} (${current}/${limit}).`);
      error.code = tier === 'guest' ? 'GUEST_QUOTA_EXCEEDED' : 'ACCOUNT_QUOTA_EXCEEDED';
      error.resource = canonicalMetric;
      error.statusCode = 429;
      error.upgradeRequired = (tier === 'guest');
      error.upgradePrompt = (tier === 'guest');
      error.current = current;
      error.used = current;
      error.limit = limit;
      error.resetAt = resetAt.toISOString();
      throw error;
    }

    this.memoryCounters.set(counterKey, current + increment);

    return {
      allowed: true,
      resource: canonicalMetric,
      currentCount: current + increment,
      limit,
      remaining: limit - (current + increment),
      resetAt: new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(),
    };
  }

  /**
   * Releases a previously reserved quota increment (ONLY on internal provider 502 failure).
   */
  async releaseQuota(userId, metricName, decrement = 1) {
    const canonicalMetric = normalizeMetric(metricName);
    const today = new Date().toISOString().slice(0, 10);
    const counterKey = `${userId}:${canonicalMetric}:${today}`;
    const current = this.memoryCounters.get(counterKey) || 0;
    this.memoryCounters.set(counterKey, Math.max(0, current - decrement));

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        try {
          await pool.query('SELECT release_quota_increment($1, $2, $3);', [userId, canonicalMetric, decrement]);
        } catch {
          // Non-fatal if DB unavailable during cleanup
        }
      }
    }
  }

  /**
   * Reads current daily usage counters across all Ask Doc & core metrics.
   */
  async getUsageSnapshot(userId, tier) {
    const policy = this.getPolicyForTier(tier);
    const today = new Date().toISOString().slice(0, 10);

    const counts = {
      uploads: this.memoryCounters.get(`${userId}:uploads:${today}`) || 0,
      pages: this.memoryCounters.get(`${userId}:pages:${today}`) || 0,
      ai_chat_messages: this.memoryCounters.get(`${userId}:ai_chat_messages:${today}`) || 0,
      source_trace_runs: this.memoryCounters.get(`${userId}:source_trace_runs:${today}`) || 0,
      ai_signal_scans: this.memoryCounters.get(`${userId}:ai_signal_scans:${today}`) || 0,
      comparisons: this.memoryCounters.get(`${userId}:comparisons:${today}`) || 0,
      translations: this.memoryCounters.get(`${userId}:translations:${today}`) || 0,
      summaries: this.memoryCounters.get(`${userId}:summaries:${today}`) || 0,
      conversions: this.memoryCounters.get(`${userId}:conversions:${today}`) || 0,
      excel_analyses: this.memoryCounters.get(`${userId}:excel_analyses:${today}`) || 0,
      evidence_reports: this.memoryCounters.get(`${userId}:evidence_reports:${today}`) || 0,
    };

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        try {
          const res = await pool.query(
            `SELECT metric_name, current_count FROM usage_counters
             WHERE user_id = $1 AND window_date = CURRENT_DATE;`,
            [userId]
          );
          for (const row of res.rows) {
            const key = normalizeMetric(row.metric_name);
            counts[key] = row.current_count;
          }
        } catch (dbErr) {
          console.error('[QuotaEngine] DB getUsageSnapshot error:', dbErr.message);
        }
      }
    }

    return { policy, counts };
  }

  getLimitForMetric(policy, metricName) {
    switch (normalizeMetric(metricName)) {
      case 'uploads': return policy.dailyUploadsLimit;
      case 'pages': return policy.dailyPagesLimit;
      case 'ai_chat_messages': return policy.dailyChatLimit;
      case 'source_trace_runs': return policy.dailySourceTraceLimit;
      case 'ai_signal_scans': return policy.dailyAiSignalsLimit;
      case 'comparisons': return policy.dailyComparisonLimit;
      case 'translations': return policy.dailyTranslationLimit;
      case 'summaries': return policy.dailySummaryLimit;
      case 'conversions': return policy.dailyConversionLimit;
      case 'excel_analyses': return policy.dailyExcelLimit || 2;
      case 'evidence_reports': return policy.dailyReportLimit || 3;
      default: return 100;
    }
  }

  resetMemoryCounters() {
    this.memoryCounters.clear();
  }
}

const quotaEngine = new QuotaEngine();

module.exports = {
  QuotaEngine,
  quotaEngine,
  normalizeMetric,
  DEFAULT_GUEST_POLICY,
  DEFAULT_REGISTERED_POLICY,
};
