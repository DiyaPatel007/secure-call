import crypto from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";

export const SESSION_COOKIE_NAME = "lms_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export type UserRole = "super_admin" | "admin" | "faculty" | "staff" | "student";

export type SessionUser = {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  studentRollNo: string | null;
  employeeId: string | null;
  avatarUrl: string | null;
  themePreference: "light" | "dark" | "system";
  status: "active" | "suspended" | "graduated" | "invited";
  mustChangePassword: boolean;
};

const DEV_SESSION_SECRET = "dev-only-session-secret-change-me-in-prod";

// The public dev default is fine on a laptop, never on a server: in production
// (unless ALLOW_DEV_SECRETS=true, set only by the local docker-compose.yml)
// a missing, default or short secret is an error instead of a silent fallback.
function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  const strict =
    process.env.NODE_ENV === "production" && process.env.ALLOW_DEV_SECRETS !== "true";
  if (strict && (!secret || secret.startsWith("dev-only-") || secret.length < 32)) {
    throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  }
  return secret || DEV_SESSION_SECRET;
}

function hashToken(rawToken: string): string {
  return crypto.createHmac("sha256", sessionSecret()).update(rawToken).digest("hex");
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function createSession(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
  });

  await db
    .update(users)
    .set({ lastLoginAt: new Date() })
    .where(eq(users.id, userId));

  return { rawToken, expiresAt };
}

export async function deleteSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      studentRollNo: users.studentRollNo,
      employeeId: users.employeeId,
      avatarUrl: users.avatarUrl,
      themePreference: users.themePreference,
      status: users.status,
      mustChangePassword: users.mustChangePassword,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    // Expiry is compared with the database clock: reading the time in JavaScript here would break
    // Next.js prerendering of every page that checks the login.
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, sql`now()`)))
    .limit(1);

  const user = rows[0];
  if (!user || user.status !== "active") return null;
  return user;
}

/** Signs the user out everywhere except the session holding keepRawToken (after a password change). */
export async function deleteOtherSessions(userId: string, keepRawToken: string): Promise<void> {
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hashToken(keepRawToken))));
}

/** Signs the user out on every device (after an admin resets their password). */
export async function deleteAllSessions(userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export function isAdminRole(role: UserRole): boolean {
  return role === "super_admin" || role === "admin";
}

export function isFacultyOrAdmin(role: UserRole): boolean {
  return role === "super_admin" || role === "admin" || role === "faculty";
}
