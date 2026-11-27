import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";

const prefSchema = z.object({
  themePreference: z.enum(["light", "dark", "system"]),
});

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = prefSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid preference" }, { status: 400 });
  }

  await db
    .update(users)
    .set({ themePreference: parsed.data.themePreference })
    .where(eq(users.id, user.id));

  return NextResponse.json({ ok: true, themePreference: parsed.data.themePreference });
}
