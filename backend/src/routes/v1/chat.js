/**
 * DocxCheck - Chat API Routes (/api/v1/chat)
 * Grounded Q&A with structured SSE streaming, session management,
 * fail-closed tenant isolation, atomic quotas, Turnstile protection,
 * citation verification, and conversation export.
 */

const express = require('express');
const { askDocService } = require('../../services/askDocService');
const { quotaEngine } = require('../../services/quotaEngine');
const { antiAbuseService } = require('../../services/antiAbuse');

function writeSseEvent(res, eventName, data) {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function createChatRouter(authMiddleware) {
  const router = express.Router();

  router.use(authMiddleware);

  // POST /api/v1/chat/sessions - Create a new chat session
  router.post('/sessions', async (req, res, next) => {
    try {
      const { title, documentScopeIds, responseLanguage } = req.body || {};
      const session = await askDocService.createSession(req.user.workspaceId, {
        title,
        documentScopeIds,
        responseLanguage,
        userId: req.user.id,
      });
      res.status(201).json({ session, requestId: req.id });
    } catch (err) {
      if (err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  // GET /api/v1/chat/sessions - List workspace sessions (newest first, paginated)
  router.get('/sessions', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const cursor = req.query.cursor || undefined;
      const sessions = await askDocService.listSessions(req.user.workspaceId, { limit, cursor });
      res.json({ sessions, requestId: req.id });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/v1/chat/sessions/:id - Update session
  router.patch('/sessions/:id', async (req, res, next) => {
    try {
      const session = await askDocService.updateSession(req.params.id, req.user.workspaceId, req.body || {});
      if (!session) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Chat session not found.', requestId: req.id },
        });
      }
      res.json({ session, requestId: req.id });
    } catch (err) {
      if (err.statusCode === 403 || err.statusCode === 404) {
        return res.status(err.statusCode).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  // DELETE /api/v1/chat/sessions/:id - Delete session and messages
  router.delete('/sessions/:id', async (req, res, next) => {
    try {
      const deleted = await askDocService.deleteSession(req.params.id, req.user.workspaceId);
      if (!deleted) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Chat session not found.', requestId: req.id },
        });
      }
      res.json({ deleted: true, requestId: req.id });
    } catch (err) {
      if (err.statusCode === 403) {
        return res.status(403).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  // GET /api/v1/chat/sessions/:id/messages - Fetch message history
  router.get('/sessions/:id/messages', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
      const cursor = req.query.cursor || undefined;
      const messages = await askDocService.getMessages(req.params.id, req.user.workspaceId, { limit, cursor });
      res.json({ messages, requestId: req.id });
    } catch (err) {
      if (err.statusCode === 403) {
        return res.status(403).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  // POST /api/v1/chat/sessions/:id/messages - Grounded Q&A with SSE streaming & JSON support
  router.post('/sessions/:id/messages', async (req, res, next) => {
    let quotaReserved = false;
    let sseOpen = false;
    const tier = req.user.tier || (req.user.isAnonymous ? 'guest' : 'registered_free');

    try {
      const {
        message,
        documentScopeIds,
        responseLanguage,
        outputFormat,
        regenerateMessageId,
        turnstileToken,
        stream,
      } = req.body || {};

      // 1. Validate user input BEFORE quota reservation
      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Message content is required.', requestId: req.id },
        });
      }

      // 2. Network burst & Turnstile challenge check
      const clientIp = antiAbuseService.extractClientIp(req);
      let risk;
      try {
        risk = antiAbuseService.inspectNetworkRisk(clientIp);
      } catch (burstErr) {
        return res.status(429).json({
          error: {
            code: burstErr.code || 'NETWORK_BURST_EXCEEDED',
            message: burstErr.message,
            requestId: req.id,
          },
        });
      }

      if (risk.requiresTurnstile) {
        const token = turnstileToken || req.header('x-turnstile-token');
        if (!token) {
          return res.status(403).json({
            error: {
              code: 'BOT_CHALLENGE_REQUIRED',
              message: 'Suspicious network burst detected. Turnstile verification required.',
              requestId: req.id,
            },
          });
        }
        const verified = await antiAbuseService.verifyTurnstileToken(token, clientIp);
        if (!verified.success) {
          return res.status(403).json({
            error: {
              code: 'BOT_CHALLENGE_FAILED',
              message: verified.error || 'Turnstile verification failed.',
              requestId: req.id,
            },
          });
        }
      }

      // 3. Fail-closed workspace & document scope authorization BEFORE quota reservation
      await askDocService.validateMessagePreflight(req.params.id, req.user.workspaceId, documentScopeIds);

      // 4. Atomic quota reservation BEFORE invoking AI provider
      let quotaResult;
      try {
        quotaResult = await quotaEngine.enforceQuota(req.user.id, tier, 'ai_chat_messages', 1);
        quotaReserved = true;
      } catch (quotaErr) {
        return res.status(429).json({
          error: {
            code: 'QUOTA_EXCEEDED',
            resource: 'ai_chat_messages',
            limit: quotaErr.limit,
            used: quotaErr.current,
            resetAt: quotaErr.resetAt,
            upgradePrompt: Boolean(quotaErr.upgradeRequired),
            message: quotaErr.message,
            requestId: req.id,
          },
        });
      }

      const wantsSse = stream !== false && (req.headers.accept || '').includes('text/event-stream');

      if (!wantsSse) {
        const result = await askDocService.processMessage(req.params.id, req.user.workspaceId, {
          message: message.trim(),
          documentScopeIds,
          responseLanguage,
          outputFormat,
          regenerateMessageId,
          quotaRemaining: quotaResult?.remaining,
        });

        return res.json({
          messageId: result.id,
          sessionId: result.sessionId,
          role: result.role,
          content: result.content,
          structuredPayload: result.structuredPayload,
          citations: result.citations,
          followUpQuestions: result.followUpQuestions,
          grounded: result.grounded,
          provider: result.modelProvider,
          modelId: result.modelId,
          latencyMs: result.latencyMs,
          quotaRemaining: quotaResult?.remaining,
          requestId: req.id,
        });
      }

      // 5. Stream structured SSE events (opened lazily on first chunk so pre-stream 502 stays HTTP 502!)
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
      });

      const openSse = () => {
        if (sseOpen || clientClosed || res.writableEnded) return false;
        sseOpen = true;
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof res.flushHeaders === 'function') res.flushHeaders();
        return true;
      };

      const safeSseWrite = (event, data) => {
        if (clientClosed || res.writableEnded) return;
        openSse();
        if (!clientClosed && !res.writableEnded) {
          writeSseEvent(res, event, data);
        }
      };

      await askDocService.processMessage(
        req.params.id,
        req.user.workspaceId,
        {
          message: message.trim(),
          documentScopeIds,
          responseLanguage,
          outputFormat,
          regenerateMessageId,
          quotaRemaining: quotaResult?.remaining,
        },
        {
          onMeta: (meta) => {
            safeSseWrite('meta', {
              requestId: req.id,
              sessionId: req.params.id,
              messageId: meta.messageId,
              provider: meta.provider,
              modelId: meta.modelId,
              quota: {
                resource: 'ai_chat_messages',
                limit: quotaResult.limit,
                remaining: quotaResult.remaining,
              },
            });
          },
          onToken: (delta) => {
            safeSseWrite('token', { delta });
          },
          onStructured: (structured) => {
            safeSseWrite('structured', structured);
          },
          onCitations: (citations) => {
            safeSseWrite('citations', citations);
          },
          onSuggestions: (suggestions) => {
            safeSseWrite('suggestions', suggestions);
          },
          onDone: (donePayload) => {
            if (!clientClosed && !res.writableEnded) {
              safeSseWrite('done', donePayload);
              res.end();
            }
          },
          onError: (err) => {
            if (!clientClosed && !res.writableEnded) {
              safeSseWrite('error', {
                code: err.code || 'AI_STREAM_ERROR',
                message: 'Provider streaming interrupted.',
                requestId: req.id,
              });
              res.end();
            }
          },
        }
      );
    } catch (err) {
      const isUpstream502 =
        err.statusCode === 502 ||
        err.statusCode === 503 ||
        err.code === 'AI_ALL_PROVIDERS_FAILED' ||
        err.code === 'AI_NO_PROVIDERS';
      if (quotaReserved && isUpstream502) {
        await quotaEngine.releaseQuota(req.user.id, 'ai_chat_messages', 1).catch(() => {});
      }

      if (res.writableEnded) {
        return;
      }

      if (sseOpen) {
        writeSseEvent(res, 'error', {
          code: err.code || 'AI_UNAVAILABLE',
          message: err.message || 'Streaming error.',
          requestId: req.id,
        });
        return res.end();
      }

      if (err.statusCode === 403 || err.statusCode === 404 || err.statusCode === 422) {
        return res.status(err.statusCode).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      if (isUpstream502) {
        return res.status(502).json({
          error: { code: 'AI_UNAVAILABLE', message: 'All AI providers are currently unavailable.', requestId: req.id },
        });
      }
      next(err);
    }
  });

  // GET /api/v1/chat/sessions/:id/export?format=md|json|txt
  router.get('/sessions/:id/export', async (req, res, next) => {
    try {
      const format = String(req.query.format || 'md').toLowerCase();
      if (!['md', 'json', 'txt'].includes(format)) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Format must be md, json, or txt.', requestId: req.id },
        });
      }

      const exported = await askDocService.exportSession(req.params.id, req.user.workspaceId, format);
      if (!exported) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Session not found.', requestId: req.id },
        });
      }

      const bodyBuf = Buffer.isBuffer(exported) ? exported : Buffer.from(String(exported), 'utf8');
      const contentType = format === 'json' ? 'application/json' : format === 'md' ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="ask-doc-session-${req.params.id.slice(0, 8)}.${format}"`);
      res.setHeader('Content-Length', String(bodyBuf.length));
      res.send(bodyBuf);
    } catch (err) {
      if (err.statusCode === 403) {
        return res.status(403).json({ error: { code: err.code, message: err.message, requestId: req.id } });
      }
      next(err);
    }
  });

  return router;
}

module.exports = { createChatRouter };
