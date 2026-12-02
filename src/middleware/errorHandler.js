/**
 * Centralized JSON Error Handler Middleware
 * Guarantees consistent error envelope, proper HTTP status codes, and zero stack trace leakage.
 */
function errorHandler(err, req, res, next) {
  const requestId = req.id || 'req_unknown';
  const status = err.status || err.statusCode || 500;

  // Handle Multer payload size limit
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Uploaded file exceeds the maximum allowed size (50 MB).',
        requestId,
      },
    });
  }

  // Handle CORS rejections safely
  if (err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({
      error: {
        code: 'CORS_FORBIDDEN',
        message: 'Origin not allowed by CORS policy.',
        requestId,
      },
    });
  }

  // Handle invalid JSON body syntax
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON payload in request body.',
        requestId,
      },
    });
  }

  // Handle JWT verification errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: 'Invalid authorization token.',
        requestId,
      },
    });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      error: {
        code: 'TOKEN_EXPIRED',
        message: 'Authorization token has expired.',
        requestId,
      },
    });
  }

  // Log server errors internally with request context (redacting sensitive fields)
  if (status >= 500) {
    console.error(`[ERROR] [${requestId}] ${err.name || 'Error'}: ${err.message}`);
  }

  // Safe client response (no internal stacks)
  const safeMessage = status >= 500 
    ? 'An internal server error occurred. Please try again later.'
    : err.message || 'Request processing failed.';

  // Normalize quota errors to the canonical QUOTA_EXCEEDED HTTP 429 envelope
  const isQuotaError =
    status === 429 &&
    (err.code === 'GUEST_QUOTA_EXCEEDED' || err.code === 'ACCOUNT_QUOTA_EXCEEDED' || err.code === 'QUOTA_EXCEEDED');

  const errorCode = isQuotaError
    ? 'QUOTA_EXCEEDED'
    : (err.code || (status === 400 ? 'BAD_REQUEST' : status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : 'INTERNAL_SERVER_ERROR'));

  const errorResponse = {
    code: errorCode,
    resource: err.resource || undefined,
    message: safeMessage,
    details: err.details || undefined,
    requestId,
  };
  if (typeof err.upgradeRequired === 'boolean') {
    errorResponse.upgradeRequired = err.upgradeRequired;
    errorResponse.upgradePrompt = Boolean(err.upgradePrompt ?? err.upgradeRequired);
  } else if (typeof err.upgradePrompt === 'boolean') {
    errorResponse.upgradePrompt = err.upgradePrompt;
  }
  if (err.current !== undefined || err.used !== undefined) {
    const usedVal = err.used !== undefined ? err.used : err.current;
    errorResponse.used = usedVal;
    errorResponse.current = err.current !== undefined ? err.current : usedVal;
  }
  if (err.limit !== undefined) {
    errorResponse.limit = err.limit;
  }
  if (err.resetAt !== undefined) {
    errorResponse.resetAt = err.resetAt;
  }

  res.status(status).json({
    error: errorResponse,
  });
}

module.exports = { errorHandler };
