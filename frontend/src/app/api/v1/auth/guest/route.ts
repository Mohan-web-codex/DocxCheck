import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { jsonResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

/**
 * POST /api/v1/auth/guest
 * Generates an anonymous visitor identity behind the scenes without visible login.
 */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  const userId = crypto.randomUUID();
  const workspaceId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24h retention

  // Generate lightweight mock JWT for immediate client session
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      workspace_id: workspaceId,
      is_anonymous: true,
      role: 'authenticated',
      exp: Math.floor(expiresAt.getTime() / 1000),
    })
  ).toString('base64');
  const signature = crypto.createHmac('sha256', process.env.JWT_SECRET || 'secret').update(`${header}.${payload}`).digest('base64');
  const token = `${header}.${payload}.${signature}`;

  const response = jsonResponse(
    {
      user: {
        id: userId,
        isAnonymous: true,
        tier: 'guest',
        expiresAt: expiresAt.toISOString(),
      },
      workspace: {
        id: workspaceId,
        name: 'Guest Workspace',
        isGuestWorkspace: true,
        expiresAt: expiresAt.toISOString(),
      },
      token,
    },
    201,
    requestId
  );

  // Set httpOnly secure session cookie
  response.cookies.set('docxcheck_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 86400, // 24 hours
    path: '/',
  });

  return response;
}
