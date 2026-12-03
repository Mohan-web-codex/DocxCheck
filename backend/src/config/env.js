const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * Loads environment variables from backend/.env first, falling back to repo-root .env
 * so both local monorepo roots and isolated backend deployments work seamlessly.
 */
function loadEnv() {
  const dotenv = require('dotenv');
  const backendEnv = path.resolve(__dirname, '..', '..', '.env');
  const rootEnv = path.resolve(__dirname, '..', '..', '..', '.env');
  if (fs.existsSync(backendEnv)) {
    dotenv.config({ path: backendEnv });
  } else if (fs.existsSync(rootEnv)) {
    dotenv.config({ path: rootEnv });
  } else {
    dotenv.config();
  }
}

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

  // Database URL check in production (PostgreSQL / Supabase is system of record)
  if (isProduction && !env.DATABASE_URL) {
    console.warn('[CONFIG WARNING] DATABASE_URL is not set in production; using in-memory fallback.');
  }

  if (errors.length > 0 && !isTest) {
    const errorMsg = `[CONFIG FATAL] Environment validation failed:\n  - ${errors.join('\n  - ')}`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  return config;
}

module.exports = { loadEnv, validateEnv };
