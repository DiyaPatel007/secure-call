// POST /api/me/password  { currentPassword, newPassword }
// The signed-in user changes their own password (required after an admin issued a one-time password).
// All their other sessions are signed out; this one stays signed in.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  deleteOtherSessions,
  getCurrentUser,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth/session";
import { checkNewPassword, hashPassword } from "@/lib/auth/password";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().max(200),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  const rawToken = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!user || !rawToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  const { currentPassword, newPassword } = parsed.data;

  const [row] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row || !verifyPassword(currentPassword, row.passwordHash)) {
    await logAudit({ actorId: user.id, action: "auth.password_change_failed", targetType: "user", targetId: user.id, req });
    return NextResponse.json({ error: "Your current password is not correct." }, { status: 400 });
  }
  if (newPassword === currentPassword) {
    return NextResponse.json({ error: "Choose a password different from the current one." }, { status: 400 });
  }
  const problem = checkNewPassword(
    newPassword,
    user.username,
    user.email.split("@")[0],
    ...user.fullName.split(/\s+/),
  );
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword), mustChangePassword: false })
    .where(eq(users.id, user.id));
  await deleteOtherSessions(user.id, rawToken);
  await logAudit({ actorId: user.id, action: "auth.password_change", targetType: "user", targetId: user.id, req });

  return NextResponse.json({ ok: true });
}
