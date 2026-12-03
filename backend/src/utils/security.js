const crypto = require('crypto');

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 */
function generateSecureOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Computes a salted SHA-256 hash of an OTP for secure storage in the database.
 */
function hashOtp(otp, salt = 'docxcheck_otp_salt') {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

/**
 * Timing-safe comparison of provided OTP against the stored hash.
 */
function verifyOtpHash(candidateOtp, storedHash, salt = 'docxcheck_otp_salt') {
  if (!candidateOtp || !storedHash) return false;
  const candidateHash = hashOtp(candidateOtp, salt);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(candidateHash, 'hex'),
      Buffer.from(storedHash, 'hex')
    );
  } catch {
    return false;
  }
}

module.exports = {
  generateSecureOtp,
  hashOtp,
  verifyOtpHash,
};
