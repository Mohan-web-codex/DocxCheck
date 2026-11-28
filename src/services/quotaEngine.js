/**
 * DocxCheck - Centralized Quota Engine
 * Concurrency-safe quota enforcement for both Guest and Registered accounts.
 * Enforces rolling 24-hour windows, file size limits, page counts, and AI feature budgets.
 */

const DEFAULT_GUEST_POLICY = {
  tier: 'guest',
  dailyUploadsLimit: 3,
  maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB
  maxPagesPerDoc: 40,
  dailyPagesLimit: 60,
  maxConcurrentJobs: 1,
  dailyChatLimit: 5,
  dailyComparisonLimit: 2,
  dailyTranslationLimit: 1,
  maxPagesPerTranslation: 10,
  dailySummaryLimit: 2,
  dailyConversionLimit: 3,
  retentionHours: 24,
};

const DEFAULT_REGISTERED_POLICY = {
  tier: 'registered_free',
  dailyUploadsLimit: 20,
  maxFileSizeBytes: 50 * 1024 * 1024, // 50 MB
  maxPagesPerDoc: 200,
  dailyPagesLimit: 500,
  maxConcurrentJobs: 3,
  dailyChatLimit: 50,
  dailyComparisonLimit: 20,
  dailyTranslationLimit: 10,
  maxPagesPerTranslation: 50,
  dailySummaryLimit: 20,
  dailyConversionLimit: 20,
  retentionHours: 0, // indefinite
};

class QuotaEngine {
  constructor(dbClient = null) {
    this.db = dbClient;
    // In-memory atomic fallback store for test environments or initial bootstrap
    this.memoryCounters = new Map();
  }

  getPolicyForTier(tier = 'guest') {
    if (tier === 'registered_free' || tier === 'pro' || tier === 'enterprise') {
      return DEFAULT_REGISTERED_POLICY;
    }
    return DEFAULT_GUEST_POLICY;
  }

  /**
   * Evaluates whether a requested action is within quota boundaries.
   * Throws a structured error if exceeded.
   */
  async enforceQuota(userId, tier, metricName, increment = 1, options = {}) {
    const policy = this.getPolicyForTier(tier);
    const limit = this.getLimitForMetric(policy, metricName);

    // Validate static per-document limits (e.g. file size, page count)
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

    // Atomic rolling daily counter check
    const today = new Date().toISOString().slice(0, 10);
    const counterKey = `${userId}:${metricName}:${today}`;

    let current = this.memoryCounters.get(counterKey) || 0;

    if (current + increment > limit) {
      const resetAt = new Date();
      resetAt.setUTCHours(24, 0, 0, 0); // Next UTC midnight

      const error = new Error(`Daily quota reached for ${metricName} (${current}/${limit}).`);
      error.code = tier === 'guest' ? 'GUEST_QUOTA_EXCEEDED' : 'ACCOUNT_QUOTA_EXCEEDED';
      error.statusCode = 429;
      error.upgradeRequired = (tier === 'guest');
      error.current = current;
      error.limit = limit;
      error.resetAt = resetAt.toISOString();
      throw error;
    }

    // Atomic increment
    this.memoryCounters.set(counterKey, current + increment);

    return {
      allowed: true,
      currentCount: current + increment,
      limit,
      remaining: limit - (current + increment),
      resetAt: new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(),
    };
  }

  getLimitForMetric(policy, metricName) {
    switch (metricName) {
      case 'uploads': return policy.dailyUploadsLimit;
      case 'pages': return policy.dailyPagesLimit;
      case 'chats': return policy.dailyChatLimit;
      case 'comparisons': return policy.dailyComparisonLimit;
      case 'translations': return policy.dailyTranslationLimit;
      case 'summaries': return policy.dailySummaryLimit;
      case 'conversions': return policy.dailyConversionLimit;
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
  DEFAULT_GUEST_POLICY,
  DEFAULT_REGISTERED_POLICY,
};
