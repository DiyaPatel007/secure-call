import { NextResponse } from "next/server";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/db/seed";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";

const createUserSchema = z.object({
  email: z.string().trim().email(),
  username: z.string().trim().min(2).max(60),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(["super_admin", "admin", "faculty", "staff", "student"]),
  studentRollNo: z.string().trim().optional().nullable(),
  employeeId: z.string().trim().optional().nullable(),
  password: z.string().min(8).default("Welcome@123"),
});

export async function GET(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const role = searchParams.get("role")?.trim();

  const conditions = [];
  if (q) {
    conditions.push(
      or(
        ilike(users.fullName, `%${q}%`),
        ilike(users.email, `%${q}%`),
        ilike(users.studentRollNo, `%${q}%`),
        ilike(users.username, `%${q}%`),
      ),
    );
  }
  if (role && role !== "all") {
    conditions.push(eq(users.role, role as "super_admin" | "admin" | "faculty" | "staff" | "student"));
  }

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      studentRollNo: users.studentRollNo,
      employeeId: users.employeeId,
      status: users.status,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(200);

  return NextResponse.json({ users: rows });
}

export async function POST(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid user data" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const [created] = await db
    .insert(users)
    .values({
      email: data.email.toLowerCase(),
      username: data.username.toLowerCase(),
      fullName: data.fullName,
      role: data.role,
      studentRollNo: data.studentRollNo || null,
      employeeId: data.employeeId || null,
      passwordHash: hashPassword(data.password),
      status: "active",
    })
    .returning({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      studentRollNo: users.studentRollNo,
      status: users.status,
    });

  return NextResponse.json({ user: created }, { status: 201 });
}
