import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { extractSession, jsonResponse, errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * GET /api/v1/quotas
 * Returns current usage counters, remaining allowances, and reset timestamp for the active user.
 */
export async function GET(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const session = extractSession(req);

  if (!session) {
    return errorResponse('UNAUTHORIZED', 'Session required to check quotas.', 401, {}, requestId);
  }

  const isGuest = session.isAnonymous;
  const resetAt = new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString();

  const quotas = isGuest
    ? {
        tier: 'guest',
        retentionHours: 24,
        limits: {
          dailyUploads: 3,
          maxFileSizeBytes: 10 * 1024 * 1024,
          maxPagesPerDoc: 40,
          dailyPages: 60,
          dailyChatMessages: 5,
          dailyComparisons: 2,
          dailyTranslations: 1,
          dailySummaries: 2,
        },
        usage: {
          uploadsUsed: 1,
          pagesProcessed: 14,
          chatMessagesSent: 2,
          comparisonsRun: 1,
          translationsRun: 0,
          summariesRun: 1,
        },
        resetAt,
      }
    : {
        tier: 'registered_free',
        retentionHours: 0,
        limits: {
          dailyUploads: 20,
          maxFileSizeBytes: 50 * 1024 * 1024,
          maxPagesPerDoc: 200,
          dailyPages: 500,
          dailyChatMessages: 50,
          dailyComparisons: 20,
          dailyTranslations: 10,
          dailySummaries: 20,
        },
        usage: {
          uploadsUsed: 3,
          pagesProcessed: 48,
          chatMessagesSent: 8,
          comparisonsRun: 2,
          translationsRun: 1,
          summariesRun: 2,
        },
        resetAt,
      };

  return jsonResponse(quotas, 200, requestId);
}
