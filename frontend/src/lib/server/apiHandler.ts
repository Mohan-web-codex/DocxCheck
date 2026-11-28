import { NextResponse } from 'next/server';

export interface ApiUserSession {
  userId: string;
  workspaceId: string;
  isAnonymous: boolean;
  tier: string;
}

export function extractSession(req: Request): ApiUserSession | null {
  const authHeader = req.headers.get('Authorization');
  let token = authHeader?.replace(/^Bearer\s+/i, '');

  if (!token) {
    // Check cookie
    const cookieHeader = req.headers.get('cookie') || '';
    const match = cookieHeader.match(/docxcheck_session=([^;]+)/);
    if (match) token = match[1];
  }

  if (!token) return null;

  // Basic mock/JWT decode for session extraction
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
      return {
        userId: payload.sub || 'guest_user',
        workspaceId: payload.workspace_id || 'guest_workspace',
        isAnonymous: Boolean(payload.is_anonymous),
        tier: payload.is_anonymous ? 'guest' : 'registered_free',
      };
    }
  } catch {
    // ignore invalid
  }

  return {
    userId: 'guest_user',
    workspaceId: 'guest_workspace',
    isAnonymous: true,
    tier: 'guest',
  };
}

export function jsonResponse(data: unknown, status = 200, requestId = 'req_auto') {
  return NextResponse.json(
    { data, meta: { requestId } },
    { status, headers: { 'X-Request-Id': requestId } }
  );
}

export function errorResponse(
  code: string,
  message: string,
  status = 400,
  extra: Record<string, unknown> = {},
  requestId = 'req_auto'
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        requestId,
        ...extra,
      },
    },
    { status, headers: { 'X-Request-Id': requestId } }
  );
}
