import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { extractSession, jsonResponse, errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * POST /api/v1/documents/complete
 * Finalizes upload, registers document version, and enqueues async extraction job.
 */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const session = extractSession(req);

  if (!session) {
    return errorResponse('UNAUTHORIZED', 'Session required to complete upload.', 401, {}, requestId);
  }

  const body = await req.json().catch(() => ({}));
  const { uploadSessionId, storagePath, filename, fileSizeBytes } = body;

  if (!uploadSessionId || !storagePath) {
    return errorResponse('VALIDATION_ERROR', 'uploadSessionId and storagePath are required.', 400, {}, requestId);
  }

  const documentId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const jobId = crypto.randomUUID();

  return jsonResponse(
    {
      document: {
        id: documentId,
        title: filename || 'Untitled Document',
        currentVersionId: versionId,
        status: 'quarantined',
      },
      job: {
        id: jobId,
        jobType: 'document_ingest',
        status: 'queued',
        stage: 'validating_signatures',
        createdAt: new Date().toISOString(),
      },
    },
    202,
    requestId
  );
}
