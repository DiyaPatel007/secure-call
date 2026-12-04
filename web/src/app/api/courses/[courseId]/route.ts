import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courses } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { logAudit } from "@/lib/audit";
import { storage } from "@/lib/storage";

const updateCourseSchema = z.object({
  code: z.string().trim().min(2).max(20).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  section: z.string().trim().max(40).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  bannerColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  termId: z.string().uuid().optional().nullable(),
  isArchived: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  regenerateJoinCode: z.boolean().optional(),
});

function generateJoinCode(): string {
  return crypto.randomBytes(4).toString("hex").slice(0, 7).toUpperCase();
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json({
    course: access.course,
    courseRole: access.courseRole,
    canManage: access.canManage,
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = updateCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid course update" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const updateFields: Partial<typeof courses.$inferInsert> = {};
  if (data.code !== undefined) updateFields.code = data.code.toUpperCase();
  if (data.title !== undefined) updateFields.title = data.title;
  if (data.section !== undefined) updateFields.section = data.section || null;
  if (data.description !== undefined) updateFields.description = data.description || null;
  if (data.bannerColor !== undefined) updateFields.bannerColor = data.bannerColor;
  if (data.departmentId !== undefined) updateFields.departmentId = data.departmentId || null;
  if (data.termId !== undefined) updateFields.termId = data.termId || null;
  if (data.isArchived !== undefined) updateFields.isArchived = data.isArchived;
  if (data.isPublished !== undefined) updateFields.isPublished = data.isPublished;
  if (data.regenerateJoinCode) updateFields.joinCode = generateJoinCode();

  if (Object.keys(updateFields).length === 0) {
    return NextResponse.json({ course: access.course });
  }

  const [updated] = await db
    .update(courses)
    .set(updateFields)
    .where(eq(courses.id, courseId))
    .returning();

  await logAudit({ actorId: user.id, action: data.isArchived === true ? "course.archive" : "course.update", targetType: "course", targetId: courseId, metadata: { fields: Object.keys(updateFields) }, req });
  return NextResponse.json({ course: updated });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const canDelete =
    access.isAdmin ||
    access.courseRole === "instructor" ||
    access.course.createdBy === user.id;

  if (!canDelete) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.delete(courses).where(eq(courses.id, courseId));
  await storage().deletePrefix(`files/${courseId}/`).catch(() => {}); // uploaded files of this course
  await logAudit({ actorId: user.id, action: "course.delete", targetType: "course", targetId: courseId, metadata: { code: access.course.code, title: access.course.title }, req });
  return NextResponse.json({ deleted: true });
}
