import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courseEnrollments, courses } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";

const joinSchema = z.object({
  joinCode: z.string().trim().min(4).max(16),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid join code" }, { status: 400 });
  }

  const code = parsed.data.joinCode.toUpperCase();
  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.joinCode, code))
    .limit(1);

  if (!course) {
    return NextResponse.json({ error: "Course not found for that join code" }, { status: 404 });
  }

  const [existing] = await db
    .select()
    .from(courseEnrollments)
    .where(
      and(
        eq(courseEnrollments.courseId, course.id),
        eq(courseEnrollments.userId, user.id),
      ),
    )
    .limit(1);

  if (!existing) {
    await db.insert(courseEnrollments).values({
      courseId: course.id,
      userId: user.id,
      courseRole: "student",
      status: "active",
    });
  }

  return NextResponse.json({ course });
}
