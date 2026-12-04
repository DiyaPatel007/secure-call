import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assignments, courseEnrollments, courseFiles, notifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";
import { removeStoredFiles } from "@/lib/files";

const createSchema = z.object({
  title: z.string().trim().min(2).max(160),
  instructionsMd: z.string().optional().nullable(),
  topicId: z.string().uuid().optional().nullable(),
  maxPoints: z.number().int().min(1).max(10000).default(100),
  dueAt: z.string().optional().nullable(),
  submissionMode: z
    .enum(["file_upload", "rich_text", "url", "code_snippet", "in_person", "mixed"])
    .default("mixed"),
});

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

  const rows = await db
    .select()
    .from(assignments)
    .where(eq(assignments.courseId, courseId))
    .orderBy(desc(assignments.createdAt));

  return NextResponse.json({ assignments: rows });
}

export async function POST(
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
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid assignment" },
      { status: 400 },
    );
  }

  const [created] = await db
    .insert(assignments)
    .values({
      courseId,
      topicId: parsed.data.topicId || null,
      title: parsed.data.title,
      instructionsMd: parsed.data.instructionsMd || null,
      maxPoints: parsed.data.maxPoints,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
      submissionMode: parsed.data.submissionMode,
    })
    .returning();

  const enrolled = await db
    .select({ userId: courseEnrollments.userId })
    .from(courseEnrollments)
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.courseRole, "student"),
        eq(courseEnrollments.status, "active"),
      ),
    );

  for (const st of enrolled) {
    await db.insert(notifications).values({
      userId: st.userId,
      courseId,
      type: "assignment_posted",
      title: `${access.course.code}: New Assignment — ${created.title}`,
      body: created.dueAt ? `Due ${created.dueAt.toLocaleString()}` : `${created.maxPoints} points`,
      href: `/courses/${courseId}/classwork`,
    });
  }

  return NextResponse.json({ assignment: created }, { status: 201 });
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
  if (!access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const assignmentId = searchParams.get("assignmentId");
  if (!assignmentId) return NextResponse.json({ error: "Missing assignmentId" }, { status: 400 });

  const files = await db
    .select({ storageKey: courseFiles.storageKey })
    .from(courseFiles)
    .where(and(eq(courseFiles.assignmentId, assignmentId), eq(courseFiles.courseId, courseId)));
  await db
    .delete(assignments)
    .where(and(eq(assignments.id, assignmentId), eq(assignments.courseId, courseId)));
  await removeStoredFiles(files.map((f) => f.storageKey));

  return NextResponse.json({ deleted: true });
}
