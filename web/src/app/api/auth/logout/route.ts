import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { deleteSessionByToken, getCurrentUser, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const user = await getCurrentUser();
    await deleteSessionByToken(rawToken);
    if (user) {
      await logAudit({ actorId: user.id, action: "auth.logout", targetType: "user", targetId: user.id, req });
    }
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
