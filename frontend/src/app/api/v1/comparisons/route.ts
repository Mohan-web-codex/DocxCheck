import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { extractSession, jsonResponse, errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * POST /api/v1/comparisons
 * Launches an asynchronous forensic comparison run across selected document versions.
 */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const session = extractSession(req);

  if (!session) {
    return errorResponse('UNAUTHORIZED', 'Session required to create comparisons.', 401, {}, requestId);
  }

  const body = await req.json().catch(() => ({}));
  const { mode = '1:1', targetDocumentVersionIds = [], sourceDocumentVersionIds = [], title } = body;

  // Guest constraint check: maximum 2 documents per comparison
  if (session.isAnonymous && (targetDocumentVersionIds.length + sourceDocumentVersionIds.length > 2)) {
    return errorResponse(
      'GUEST_QUOTA_EXCEEDED',
      'Guest comparisons are limited to 2 documents (1:1 mode). Upgrade to a free registered account for M:N multi-document comparison.',
      429,
      { upgradeRequired: true },
      requestId
    );
  }

  const comparisonId = crypto.randomUUID();
  const jobId = crypto.randomUUID();

  return jsonResponse(
    {
      comparisonId,
      title: title || `Comparison (${mode})`,
      mode,
      job: {
        id: jobId,
        jobType: 'similarity_compare',
        status: 'queued',
        stage: 'candidate_retrieval',
        createdAt: new Date().toISOString(),
      },
    },
    202,
    requestId
  );
}
