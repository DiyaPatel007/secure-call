import { NextResponse } from "next/server";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  createSession,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Email or username is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const { identifier, password } = parsed.data;
  const normalized = identifier.toLowerCase();

  const [user] = await db
    .select()
    .from(users)
    .where(or(eq(users.email, normalized), eq(users.username, normalized)))
    .limit(1);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    await logAudit({
      actorId: user?.id,
      action: "auth.login_failed",
      targetType: "user",
      targetId: user?.id,
      metadata: { identifier: normalized },
      req,
    });
    return NextResponse.json(
      { error: "Invalid email/username or password" },
      { status: 401 },
    );
  }

  if (user.status !== "active") {
    return NextResponse.json(
      { error: `Account is ${user.status}. Contact an administrator.` },
      { status: 403 },
    );
  }

  const { rawToken, expiresAt } = await createSession(user.id, {
    ipAddress: req.headers.get("x-forwarded-for"),
    userAgent: req.headers.get("user-agent"),
  });
  await logAudit({ actorId: user.id, action: "auth.login", targetType: "user", targetId: user.id, req });

  const res = NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      themePreference: user.themePreference,
      mustChangePassword: user.mustChangePassword,
    },
  });

  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return res;
}
