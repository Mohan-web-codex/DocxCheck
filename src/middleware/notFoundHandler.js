/**
 * 404 Catch-All Handler for API Routes
 * Returns a standardized JSON 404 response rather than Express's default HTML page.
 */
function notFoundHandler(req, res) {
  const requestId = req.id || 'req_unknown';
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `API route not found: ${req.method} ${req.originalUrl || req.url}`,
      requestId,
    },
  });
}

module.exports = { notFoundHandler };
