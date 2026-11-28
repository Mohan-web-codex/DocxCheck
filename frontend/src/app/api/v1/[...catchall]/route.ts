import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { errorResponse } from '@/lib/server/apiHandler';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  return errorResponse('NOT_FOUND', `API route not found: ${req.nextUrl.pathname}`, 404, {}, requestId);
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  return errorResponse('NOT_FOUND', `API route not found: ${req.nextUrl.pathname}`, 404, {}, requestId);
}

export async function PUT(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  return errorResponse('NOT_FOUND', `API route not found: ${req.nextUrl.pathname}`, 404, {}, requestId);
}

export async function DELETE(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || `req_${crypto.randomUUID()}`;
  return errorResponse('NOT_FOUND', `API route not found: ${req.nextUrl.pathname}`, 404, {}, requestId);
}
