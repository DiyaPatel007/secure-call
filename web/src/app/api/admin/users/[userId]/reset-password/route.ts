// POST /api/admin/users/:userId/reset-password  ->  { password }
// For a user who forgot their password: issues a new one-time password (shown to the admin once),
// signs the user out everywhere, and makes them choose their own password at the next sign-in.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { deleteAllSessions, getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { generateTempPassword, hashPassword } from "@/lib/auth/password";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { userId } = await params;
  if (userId === actor.id) {
    return NextResponse.json({ error: "Use “Change password” in your own menu instead." }, { status: 400 });
  }

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

  // An admin must not be able to take over a super admin's account.
  if (target.role === "super_admin" && actor.role !== "super_admin") {
    return NextResponse.json({ error: "Only a super admin can reset a super admin's password." }, { status: 403 });
  }

  const password = generateTempPassword();
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), mustChangePassword: true })
    .where(eq(users.id, userId));
  await deleteAllSessions(userId);
  await logAudit({ actorId: actor.id, action: "user.password_reset", targetType: "user", targetId: userId, req });

  return NextResponse.json({ password });
}
