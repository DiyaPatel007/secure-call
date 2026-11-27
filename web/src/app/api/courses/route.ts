import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courseEnrollments, courses } from "@/db/schema";
import { getCurrentUser, isAdminRole, isFacultyOrAdmin } from "@/lib/auth/session";

const createCourseSchema = z.object({
  code: z.string().trim().min(2).max(20),
  title: z.string().trim().min(2).max(120),
  section: z.string().trim().max(40).optional(),
  description: z.string().trim().max(2000).optional(),
  bannerColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

function generateJoinCode(): string {
  return crypto.randomBytes(4).toString("hex").slice(0, 7).toUpperCase();
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isAdminRole(user.role)) {
    const allCourses = await db
      .select()
      .from(courses)
      .orderBy(desc(courses.createdAt))
      .limit(100);
    return NextResponse.json({ courses: allCourses });
  }

  const enrolled = await db
    .select({
      id: courses.id,
      code: courses.code,
      title: courses.title,
      section: courses.section,
      description: courses.description,
      joinCode: courses.joinCode,
      bannerColor: courses.bannerColor,
      courseRole: courseEnrollments.courseRole,
    })
    .from(courseEnrollments)
    .innerJoin(courses, eq(courseEnrollments.courseId, courses.id))
    .where(eq(courseEnrollments.userId, user.id))
    .orderBy(desc(courses.createdAt));

  return NextResponse.json({ courses: enrolled });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !isFacultyOrAdmin(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid course data" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const [created] = await db
    .insert(courses)
    .values({
      code: data.code.toUpperCase(),
      title: data.title,
      section: data.section || null,
      description: data.description || null,
      bannerColor: data.bannerColor || "#d97724",
      joinCode: generateJoinCode(),
      createdBy: user.id,
    })
    .returning();

  await db.insert(courseEnrollments).values({
    courseId: created.id,
    userId: user.id,
    courseRole: "instructor",
    status: "active",
  });

  return NextResponse.json({ course: created }, { status: 201 });
}
