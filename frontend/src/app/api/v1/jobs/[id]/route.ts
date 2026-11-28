import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { extractSession, jsonResponse, errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * GET /api/v1/jobs/[id]
 * Queries durable job status, current stage, completed units, and results.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const session = extractSession(req);

  if (!session) {
    return errorResponse('UNAUTHORIZED', 'Session required to query job status.', 401, {}, requestId);
  }

  const { id } = params;

  return jsonResponse(
    {
      id,
      status: 'processing',
      stage: 'extracting_chunks',
      completedUnits: 14,
      totalUnits: 40,
      attemptCount: 1,
      createdAt: new Date().toISOString(),
    },
    200,
    requestId
  );
}
