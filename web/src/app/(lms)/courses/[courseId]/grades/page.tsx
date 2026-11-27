import { redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courseEnrollments, submissions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { CourseGradesClient } from "@/components/lms/CourseGradesClient";

export const instant = false;

export default async function CourseGradesPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  const [courseAssignments, studentList, allSubs] = await Promise.all([
    db
      .select()
      .from(assignments)
      .where(eq(assignments.courseId, courseId))
      .orderBy(desc(assignments.createdAt)),
    access.canManage
      ? db
          .select({
            id: users.id,
            fullName: users.fullName,
            studentRollNo: users.studentRollNo,
          })
          .from(courseEnrollments)
          .innerJoin(users, eq(courseEnrollments.userId, users.id))
          .where(
            and(
              eq(courseEnrollments.courseId, courseId),
              eq(courseEnrollments.courseRole, "student"),
              eq(courseEnrollments.status, "active"),
            ),
          )
          .orderBy(asc(users.fullName))
      : Promise.resolve([
          {
            id: user.id,
            fullName: user.fullName,
            studentRollNo: user.studentRollNo,
          },
        ]),
    access.canManage
      ? db
          .select({
            id: submissions.id,
            assignmentId: submissions.assignmentId,
            studentId: submissions.studentId,
            score: submissions.score,
            status: submissions.status,
            feedbackMd: submissions.feedbackMd,
          })
          .from(submissions)
          .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
          .where(eq(assignments.courseId, courseId))
      : db
          .select({
            id: submissions.id,
            assignmentId: submissions.assignmentId,
            studentId: submissions.studentId,
            score: submissions.score,
            status: submissions.status,
            feedbackMd: submissions.feedbackMd,
          })
          .from(submissions)
          .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
          .where(
            and(
              eq(assignments.courseId, courseId),
              eq(submissions.studentId, user.id),
            ),
          ),
  ]);

  const initialCells: Record<
    string,
    {
      submissionId: string | null;
      status: string;
      score: number | null;
      feedbackMd: string | null;
    }
  > = {};

  for (const s of allSubs) {
    initialCells[`${s.studentId}:${s.assignmentId}`] = {
      submissionId: s.id,
      status: s.status,
      score: s.score,
      feedbackMd: s.feedbackMd,
    };
  }

  return (
    <CourseGradesClient
      canManage={access.canManage}
      assignments={courseAssignments.map((a) => ({
        id: a.id,
        title: a.title,
        maxPoints: a.maxPoints,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
      }))}
      students={studentList}
      initialCells={initialCells}
    />
  );
}
