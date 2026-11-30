import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { generateTempPassword, hashPassword } from "@/lib/auth/password";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

const rowSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2),
  role: z.enum(["admin", "faculty", "staff", "student"]).default("student"),
  studentRollNo: z.string().trim().optional(),
  username: z.string().trim().optional(),
});

export async function POST(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const csvText = typeof body?.csv === "string" ? body.csv : "";
  if (!csvText.trim()) {
    return NextResponse.json({ error: "Empty CSV payload" }, { status: 400 });
  }

  const lines = csvText
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return NextResponse.json(
      { error: "CSV must include a header row and at least one data row" },
      { status: 400 },
    );
  }

  const headers = lines[0].split(",").map((h: string) => h.trim().toLowerCase());
  let imported = 0;
  const errors: Array<{ line: number; error: string }> = [];
  // One random one-time password per new user, returned once so the admin can hand them out.
  const credentials: Array<{ email: string; username: string; fullName: string; password: string }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c: string) => c.trim());
    const record: Record<string, string> = {};
    headers.forEach((h: string, idx: number) => {
      record[h] = cols[idx] ?? "";
    });

    const parsed = rowSchema.safeParse({
      email: record.email,
      fullName: record.fullname || record.full_name || record.name,
      role: record.role || "student",
      studentRollNo: record.roll_no || record.student_roll_no || record.studentrollno || undefined,
      username: record.username || undefined,
    });

    if (!parsed.success) {
      errors.push({ line: i + 1, error: parsed.error.issues[0]?.message ?? "Invalid row" });
      continue;
    }

    const u = parsed.data;
    const username = (u.username || u.email.split("@")[0]).toLowerCase();

    const password = generateTempPassword();
    const [row] = await db
      .insert(users)
      .values({
        email: u.email.toLowerCase(),
        username,
        fullName: u.fullName,
        role: u.role,
        studentRollNo: u.studentRollNo ?? null,
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        status: "active",
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!row) {
      errors.push({ line: i + 1, error: `${u.email} (or username ${username}) already exists, skipped` });
      continue;
    }
    imported++;
    credentials.push({ email: u.email.toLowerCase(), username, fullName: u.fullName, password });
  }

  await logAudit({ actorId: actor.id, action: "user.import", targetType: "user", metadata: { imported, errors: errors.length }, req });
  return NextResponse.json({ imported, errors, credentials });
}
