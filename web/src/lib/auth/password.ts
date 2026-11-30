import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt) as (password: string, salt: string, keylen: number) => Promise<Buffer>;

/**
 * Hash a password with scrypt. Format `scrypt:<salt>:<derived>`, the same as the seed script
 * and verifyPassword() in session.ts. Async, so importing 350 students doesn't freeze the server.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

// No 0/O, 1/l/I: these passwords are read off a sheet or screen and typed by hand.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A random one-time password like "Xk7p-m3Qa-9tWz" (about 71 bits of randomness). */
export function generateTempPassword(): string {
  const chars = Array.from(crypto.randomBytes(12), (b) => ALPHABET[b % ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join("")).join("-");
}

export const MIN_PASSWORD_LENGTH = 10;

/** Returns an error message, or null if the new password is acceptable. */
export function checkNewPassword(password: string, ...forbidden: (string | null | undefined)[]): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  const lower = password.toLowerCase();
  for (const word of forbidden) {
    // Only parts of 4+ letters: a short name like "One" would otherwise block "Stone".
    if (word && word.length >= 4 && lower.includes(word.toLowerCase())) {
      return "Don't use your name, email or username in your password.";
    }
  }
  if (["welcome@123", "password123", "admin@12345", "1234567890"].includes(lower)) {
    return "That password is too common.";
  }
  return null;
}
