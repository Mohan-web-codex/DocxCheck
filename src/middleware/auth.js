const jwt = require('jsonwebtoken');

/**
 * Creates an authentication middleware scoped to the configured JWT secret.
 */
function createAuthMiddleware(jwtSecret) {
  return function authMiddleware(req, res, next) {
    const authHeader = req.header('Authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '');

    if (!token) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Access denied. No authorization token provided.',
          requestId: req.id || 'req_unknown',
        },
      });
    }

    try {
      const decoded = jwt.verify(token, jwtSecret);
      // Normalize user context for both hybrid guest/Supabase and legacy MongoDB tokens
      req.user = {
        ...decoded,
        id: decoded.sub || decoded._id || 'user_unknown',
        _id: decoded._id || decoded.sub,
        workspaceId: decoded.workspace_id || (decoded.sub ? `ws_${decoded.sub}` : (decoded._id ? `ws_${decoded._id}` : null)),
        isAnonymous: Boolean(decoded.is_anonymous),
        tier: decoded.is_anonymous ? 'guest' : (decoded.tier || 'registered_free'),
      };
      next();
    } catch (ex) {
      const isExpired = ex.name === 'TokenExpiredError';
      return res.status(401).json({
        error: {
          code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
          message: isExpired ? 'Authorization token has expired.' : 'Invalid authorization token.',
          requestId: req.id || 'req_unknown',
        },
      });
    }
  };
}

module.exports = { createAuthMiddleware };
