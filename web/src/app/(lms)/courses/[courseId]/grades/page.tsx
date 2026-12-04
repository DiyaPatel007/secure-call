import { redirect } from "next/navigation";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courseEnrollments, quizAttempts, quizQuestions, quizzes, submissions, users } from "@/db/schema";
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

  // Published quizzes appear as gradebook columns, scored by each student's best attempt.
  const [courseQuizzes, quizTotals, bestAttempts] = await Promise.all([
    db
      .select({ id: quizzes.id, title: quizzes.title, dueAt: quizzes.dueAt })
      .from(quizzes)
      .where(and(eq(quizzes.courseId, courseId), isNotNull(quizzes.publishedAt)))
      .orderBy(desc(quizzes.createdAt)),
    db
      .select({ quizId: quizQuestions.quizId, total: sql<number>`coalesce(sum(${quizQuestions.points}), 0)::int` })
      .from(quizQuestions)
      .innerJoin(quizzes, eq(quizQuestions.quizId, quizzes.id))
      .where(eq(quizzes.courseId, courseId))
      .groupBy(quizQuestions.quizId),
    db
      .select({
        quizId: quizAttempts.quizId,
        studentId: quizAttempts.studentId,
        best: sql<number>`max(${quizAttempts.autoScore})::int`,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .where(
        and(
          eq(quizzes.courseId, courseId),
          isNotNull(quizAttempts.submittedAt),
          access.canManage ? undefined : eq(quizAttempts.studentId, user.id),
        ),
      )
      .groupBy(quizAttempts.quizId, quizAttempts.studentId),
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

  for (const b of bestAttempts) {
    initialCells[`${b.studentId}:quiz:${b.quizId}`] = {
      submissionId: null,
      status: "returned",
      score: b.best,
      feedbackMd: "Quiz, graded automatically (best attempt).",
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
        kind: "assignment" as "assignment" | "quiz",
      })).concat(
        courseQuizzes.map((q) => ({
          id: `quiz:${q.id}`,
          title: `Quiz: ${q.title}`,
          maxPoints: quizTotals.find((t) => t.quizId === q.id)?.total ?? 0,
          dueAt: q.dueAt ? q.dueAt.toISOString() : null,
          kind: "quiz" as const,
        })),
      )}
      students={studentList}
      initialCells={initialCells}
    />
  );
}
