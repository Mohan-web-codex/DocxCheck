import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { extractSession, jsonResponse, errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * POST /api/v1/documents/upload
 * Initiates an upload session and returns a pre-signed URL to private quarantine.
 */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const session = extractSession(req);

  if (!session) {
    return errorResponse('UNAUTHORIZED', 'Valid guest or account session required.', 401, {}, requestId);
  }

  const body = await req.json().catch(() => ({}));
  const { filename, declaredSizeBytes, declaredMimeType, clientSha256 } = body;

  if (!filename || !declaredSizeBytes || !clientSha256) {
    return errorResponse('VALIDATION_ERROR', 'filename, declaredSizeBytes, and clientSha256 are required.', 400, {}, requestId);
  }

  // Enforce guest file size limit (10 MB)
  const maxBytes = session.isAnonymous ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
  if (declaredSizeBytes > maxBytes) {
    return errorResponse(
      'FILE_SIZE_LIMIT_EXCEEDED',
      `File size exceeds the ${session.tier} maximum limit of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      413,
      { upgradeRequired: session.isAnonymous },
      requestId
    );
  }

  const uploadSessionId = crypto.randomUUID();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `quarantine/${session.workspaceId}/${uploadSessionId}/${safeName}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const uploadUrl = `https://storage.docxcheck.internal/quarantine-private/${storagePath}?token=${crypto.randomBytes(16).toString('hex')}&expires=${Date.now() + 900000}`;

  return jsonResponse(
    {
      uploadSessionId,
      uploadUrl,
      storagePath,
      bucket: 'quarantine-private',
      expiresAt,
    },
    201,
    requestId
  );
}
