import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assignments, submissions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";

const submitSchema = z.object({
  action: z.enum(["turn_in", "unsubmit"]).default("turn_in"),
  textContent: z.string().optional().nullable(),
  linkUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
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
  if (!access || !access.canAccess) {
    return NextResponse.json({ error: "You are not enrolled in this course" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid submission" },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.assignmentId, assignmentId),
        eq(submissions.studentId, user.id),
      ),
    )
    .limit(1);

  if (parsed.data.action === "unsubmit") {
    if (!existing) {
      return NextResponse.json({ error: "No submission to unsubmit" }, { status: 404 });
    }
    const [updated] = await db
      .update(submissions)
      .set({ status: "draft" })
      .where(eq(submissions.id, existing.id))
      .returning();
    return NextResponse.json({ submission: updated });
  }

  const isLate = assignment.dueAt ? new Date() > new Date(assignment.dueAt) : false;
  const nextStatus = isLate ? "late" : "turned_in";

  if (existing) {
    const [updated] = await db
      .update(submissions)
      .set({
        textContent:
          parsed.data.textContent !== undefined
            ? parsed.data.textContent
            : existing.textContent,
        linkUrl:
          parsed.data.linkUrl !== undefined
            ? parsed.data.linkUrl || null
            : existing.linkUrl,
        status: nextStatus,
        submittedAt: new Date(),
      })
      .where(eq(submissions.id, existing.id))
      .returning();
    return NextResponse.json({ submission: updated });
  }

  const [created] = await db
    .insert(submissions)
    .values({
      assignmentId,
      studentId: user.id,
      textContent: parsed.data.textContent ?? null,
      linkUrl: parsed.data.linkUrl || null,
      status: nextStatus,
      submittedAt: new Date(),
    })
    .returning();

  return NextResponse.json({ submission: created }, { status: 201 });
}
