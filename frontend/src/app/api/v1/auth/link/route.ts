import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { extractSession, jsonResponse, errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * POST /api/v1/auth/link
 * Links an active anonymous guest session to a permanent account identity (Email / Google OAuth).
 * Preserves all documents, history, and active workspaces.
 */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const session = extractSession(req);

  if (!session) {
    return errorResponse('UNAUTHORIZED', 'No active session found to link.', 401, {}, requestId);
  }

  const body = await req.json().catch(() => ({}));
  const { email, authProvider = 'email_magic_link' } = body;

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return errorResponse('VALIDATION_ERROR', 'A valid email address is required for account linking.', 400, {}, requestId);
  }

  // Issue permanent registered JWT
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(
    JSON.stringify({
      sub: session.userId,
      workspace_id: session.workspaceId,
      email,
      is_anonymous: false,
      role: 'authenticated',
    })
  ).toString('base64');
  const signature = crypto.createHmac('sha256', process.env.JWT_SECRET || 'secret').update(`${header}.${payload}`).digest('base64');
  const permanentToken = `${header}.${payload}.${signature}`;

  const response = jsonResponse(
    {
      user: {
        id: session.userId,
        email,
        isAnonymous: false,
        tier: 'registered_free',
        expiresAt: null, // Indefinite retention
      },
      message: 'Account linked successfully. All workspace documents and history preserved.',
      token: permanentToken,
    },
    200,
    requestId
  );

  response.cookies.set('docxcheck_session', permanentToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 86400, // 30 days
    path: '/',
  });

  return response;
}
