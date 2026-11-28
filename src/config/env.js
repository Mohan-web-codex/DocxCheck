const crypto = require('crypto');

/**
 * Validates required environment variables and fails fast if critical secrets are missing or weak.
 */
function validateEnv(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const isTest = env.NODE_ENV === 'test';

  const config = {
    env: env.NODE_ENV || 'development',
    port: parseInt(env.PORT || '5000', 10),
    jwtSecret: env.JWT_SECRET,
    mongodbUri: env.MONGODB_URI,
    geminiApiKey: env.GEMINI_API_KEY,
    frontendUrl: env.FRONTEND_URL || 'http://localhost:3000',
  };

  const errors = [];

  // JWT Secret validation: Disallow default/weak fallback keys
  if (!config.jwtSecret) {
    if (isProduction) {
      errors.push('JWT_SECRET is required in production and cannot be empty.');
    } else if (!isTest) {
      // In development, require setting it explicitly or provide a warning
      errors.push('JWT_SECRET is required. Generate a secure 32+ character random secret.');
    } else {
      // Test mode fallback with high entropy
      config.jwtSecret = 'test_environment_secure_jwt_secret_32_chars_minimum!';
    }
  } else if (config.jwtSecret === 'fallback_secret_key' || config.jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters long and cannot use well-known fallback strings.');
  }

  // MongoDB URI validation
  if (!config.mongodbUri) {
    if (isProduction) {
      errors.push('MONGODB_URI is required in production.');
    } else if (!isTest) {
      // In dev, default to local if not provided
      config.mongodbUri = 'mongodb://localhost:27017/docxcheck';
    }
  }

  if (errors.length > 0 && !isTest) {
    const errorMsg = `[CONFIG FATAL] Environment validation failed:\n  - ${errors.join('\n  - ')}`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  return config;
}

module.exports = { validateEnv };
