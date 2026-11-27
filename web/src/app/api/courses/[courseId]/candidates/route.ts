import { NextResponse } from "next/server";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const role = searchParams.get("role")?.trim();

  const conditions = [eq(users.status, "active")];
  if (q) {
    conditions.push(
      or(
        ilike(users.fullName, `%${q}%`),
        ilike(users.email, `%${q}%`),
        ilike(users.studentRollNo, `%${q}%`),
        ilike(users.username, `%${q}%`),
      )!,
    );
  }
  if (role && role !== "all") {
    conditions.push(
      eq(users.role, role as "super_admin" | "admin" | "faculty" | "staff" | "student"),
    );
  }

  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      username: users.username,
      studentRollNo: users.studentRollNo,
      employeeId: users.employeeId,
      role: users.role,
    })
    .from(users)
    .where(and(...conditions))
    .orderBy(asc(users.fullName))
    .limit(100);

  return NextResponse.json({ users: rows });
}
