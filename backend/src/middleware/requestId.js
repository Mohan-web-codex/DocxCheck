const crypto = require('crypto');

/**
 * Middleware that assigns or preserves a unique X-Request-Id header on every inbound request.
 */
function requestIdMiddleware(req, res, next) {
  const headerId = req.headers['x-request-id'];
  const requestId = (typeof headerId === 'string' && headerId.trim()) 
    ? headerId.trim() 
    : `req_${crypto.randomUUID()}`;

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

module.exports = { requestIdMiddleware };
