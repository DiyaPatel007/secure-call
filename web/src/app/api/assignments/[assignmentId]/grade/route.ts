import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assignments, notifications, submissions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";

const gradeSchema = z.object({
  submissionId: z.string().uuid().optional().nullable(),
  studentId: z.string().uuid().optional(),
  score: z.number().int().min(0),
  feedbackMd: z.string().optional().nullable(),
  returnToStudent: z.boolean().default(true),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ assignmentId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { assignmentId } = await params;
  const [assignment] = await db
    .select()
    .from(assignments)
    .where(eq(assignments.id, assignmentId))
    .limit(1);

  if (!assignment) {
    return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
  }

  const access = await getCourseAccess(assignment.courseId, user);
  if (!access || !access.canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = gradeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid grade payload" }, { status: 400 });
  }

  if (!parsed.data.submissionId && !parsed.data.studentId) {
    return NextResponse.json(
      { error: "Provide submissionId or studentId" },
      { status: 400 },
    );
  }

  if (parsed.data.score > assignment.maxPoints) {
    return NextResponse.json(
      { error: `The score can be at most ${assignment.maxPoints} for this assignment.` },
      { status: 400 },
    );
  }

  const nextStatus = parsed.data.returnToStudent ? "returned" : "turned_in";
  let result;

  if (parsed.data.submissionId) {
    const [updated] = await db
      .update(submissions)
      .set({
        score: parsed.data.score,
        feedbackMd: parsed.data.feedbackMd ?? null,
        gradedBy: user.id,
        gradedAt: new Date(),
        status: nextStatus,
        returnedAt: parsed.data.returnToStudent ? new Date() : null,
      })
      .where(
        and(
          eq(submissions.id, parsed.data.submissionId),
          eq(submissions.assignmentId, assignmentId),
        ),
      )
      .returning();
    result = updated;
  } else if (parsed.data.studentId) {
    const [existing] = await db
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.assignmentId, assignmentId),
          eq(submissions.studentId, parsed.data.studentId),
        ),
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(submissions)
        .set({
          score: parsed.data.score,
          feedbackMd: parsed.data.feedbackMd ?? null,
          gradedBy: user.id,
          gradedAt: new Date(),
          status: nextStatus,
          returnedAt: parsed.data.returnToStudent ? new Date() : null,
        })
        .where(eq(submissions.id, existing.id))
        .returning();
      result = updated;
    } else {
      const [created] = await db
        .insert(submissions)
        .values({
          assignmentId,
          studentId: parsed.data.studentId,
          score: parsed.data.score,
          feedbackMd: parsed.data.feedbackMd ?? null,
          gradedBy: user.id,
          gradedAt: new Date(),
          status: nextStatus,
          returnedAt: parsed.data.returnToStudent ? new Date() : null,
        })
        .returning();
      result = created;
    }
  }

  if (result && parsed.data.returnToStudent) {
    await db.insert(notifications).values({
      userId: result.studentId,
      courseId: assignment.courseId,
      type: "assignment_graded",
      title: `Graded: ${assignment.title} (${result.score}/${assignment.maxPoints})`,
      body: result.feedbackMd ? result.feedbackMd.slice(0, 140) : undefined,
      href: `/courses/${assignment.courseId}/grades`,
    });
  }

  return NextResponse.json({ submission: result });
}
