import crypto from 'node:crypto';

/**
 * Hash a plain password using scrypt.
 * Returns a string in the format `scrypt:<salt>:<derived>` matching the seed implementation.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}
