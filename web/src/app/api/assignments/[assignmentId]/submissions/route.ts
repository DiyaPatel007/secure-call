import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courseEnrollments, submissions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";

export async function GET(
  _req: Request,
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
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!access.canManage) {
    const [own] = await db
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.assignmentId, assignmentId),
          eq(submissions.studentId, user.id),
        ),
      )
      .limit(1);

    return NextResponse.json({ assignment, submissions: own ? [own] : [] });
  }

  const [students, subs] = await Promise.all([
    db
      .select({
        studentId: users.id,
        fullName: users.fullName,
        email: users.email,
        studentRollNo: users.studentRollNo,
      })
      .from(courseEnrollments)
      .innerJoin(users, eq(courseEnrollments.userId, users.id))
      .where(
        and(
          eq(courseEnrollments.courseId, assignment.courseId),
          eq(courseEnrollments.courseRole, "student"),
          eq(courseEnrollments.status, "active"),
        ),
      )
      .orderBy(asc(users.fullName)),
    db
      .select()
      .from(submissions)
      .where(eq(submissions.assignmentId, assignmentId)),
  ]);

  const subByStudent = new Map(subs.map((s) => [s.studentId, s]));

  const rows = students.map((st) => {
    const sub = subByStudent.get(st.studentId);
    return {
      studentId: st.studentId,
      fullName: st.fullName,
      email: st.email,
      studentRollNo: st.studentRollNo,
      submissionId: sub?.id ?? null,
      status: sub?.status ?? "assigned",
      textContent: sub?.textContent ?? null,
      linkUrl: sub?.linkUrl ?? null,
      submittedAt: sub?.submittedAt ?? null,
      score: sub?.score ?? null,
      feedbackMd: sub?.feedbackMd ?? null,
      gradedAt: sub?.gradedAt ?? null,
      returnedAt: sub?.returnedAt ?? null,
    };
  });

  return NextResponse.json({ assignment, rosterSubmissions: rows });
}
