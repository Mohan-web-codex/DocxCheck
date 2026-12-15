/**
 * DocxCheck - V1 Authentication Route Handler
 * Manages zero-login anonymous guest sessions and verified account linking.
 */

const express = require('express');
const { authService } = require('../../services/authService');
const { antiAbuseService } = require('../../services/antiAbuse');

function createAuthRouter(jwtSecret) {
  const router = express.Router();

  /**
   * POST /api/v1/auth/guest
   * Establishes or restores an anonymous guest session.
   */
  router.post('/guest', async (req, res, next) => {
    try {
      const clientIp = antiAbuseService.extractClientIp(req);
      const risk = antiAbuseService.inspectNetworkRisk(clientIp);

      const { installationId, turnstileToken } = req.body || {};

      if (risk.requiresTurnstile && !turnstileToken) {
        return res.status(403).json({
          error: {
            code: 'BOT_CHALLENGE_REQUIRED',
            message: 'Suspicious network burst detected. Cloudflare Turnstile token required.',
            requestId: req.id,
          },
        });
      }

      const session = authService.createAnonymousSession(installationId, { clientIp });
      if (session.persisted) {
        await session.persisted;
      }

      // Set httpOnly cookie for session persistence across refreshes
      res.cookie('docxcheck_guest_token', session.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      res.status(201).json({
        success: true,
        data: {
          user: session.user,
          workspace: session.workspace,
          token: session.token,
          expiresAt: session.expiresAt,
        },
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/v1/auth/link
   * Links an anonymous guest session to a permanent account identity.
   */
  router.post('/link', async (req, res, next) => {
    try {
      const { email, code, provider = 'email_magic_link' } = req.body || {};

      if (!email || !email.includes('@')) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A valid email address is required for account linking.',
            requestId: req.id,
          },
        });
      }

      // Extract guest identity from token
      const authHeader = req.header('Authorization');
      const token = authHeader?.replace(/^Bearer\s+/i, '');
      const decoded = authService.verifySessionToken(token);

      if (!decoded || !decoded.sub) {
        return res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Valid guest authorization token required to link account.',
            requestId: req.id,
          },
        });
      }

      const linkResult = authService.linkGuestAccount(decoded.sub, {
        email,
        authProvider: provider,
      });
      if (linkResult.persisted) {
        await linkResult.persisted;
      }

      res.json({
        success: true,
        data: linkResult,
        meta: {
          requestId: req.id,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
