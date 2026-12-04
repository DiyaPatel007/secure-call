import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  attendanceRecords,
  attendanceSessions,
  courseEnrollments,
  quizAttempts,
  quizQuestions,
  quizzes,
  submissions,
  users,
} from "@/db/schema";

// Points, levels, badges and streaks, worked out from what students already do in a course
// (handing in work, quizzes, attendance). Nothing extra is stored, so the numbers can't drift
// and teachers don't have to award anything by hand.
//
// Points
//   assignment handed in on time  +10   (late +4)       graded: up to +5 more for the score
//   quiz finished                 +5    plus up to +10 for the best score
//   class attended                +5    (late +2)
// Level: one level per 50 points.

export const POINTS_PER_LEVEL = 50;

export type BadgeId = "first_steps" | "punctual" | "quiz_ace" | "regular" | "all_rounder" | "on_fire";

export const BADGES: Record<BadgeId, { title: string; description: string }> = {
  first_steps: { title: "First steps", description: "Handed in your first piece of work" },
  punctual: { title: "Punctual", description: "Handed in 5 assignments on time" },
  quiz_ace: { title: "Quiz ace", description: "Scored full marks on a quiz" },
  regular: { title: "Regular", description: "Attended 5 classes" },
  all_rounder: { title: "All-rounder", description: "Did an assignment, a quiz and attended a class" },
  on_fire: { title: "On fire", description: "3 assignments in a row on time" },
};

export type StudentProgress = {
  studentId: string;
  fullName: string;
  studentRollNo: string | null;
  points: number;
  level: number;
  levelProgress: number; // 0..1 towards the next level
  breakdown: { assignments: number; quizzes: number; attendance: number };
  badges: BadgeId[];
  streak: number; // assignments handed in on time in a row, most recent first
  counts: { onTime: number; late: number; quizzes: number; attended: number };
};

export async function courseProgress(courseId: string): Promise<StudentProgress[]> {
  const students = await db
    .select({ id: users.id, fullName: users.fullName, studentRollNo: users.studentRollNo })
    .from(courseEnrollments)
    .innerJoin(users, eq(courseEnrollments.userId, users.id))
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.courseRole, "student"),
        eq(courseEnrollments.status, "active"),
      ),
    )
    .orderBy(asc(users.fullName));
  if (students.length === 0) return [];

  const [asg, subs, quizTotals, best, attendance] = await Promise.all([
    db
      .select({ id: assignments.id, dueAt: assignments.dueAt, maxPoints: assignments.maxPoints })
      .from(assignments)
      .where(eq(assignments.courseId, courseId))
      .orderBy(asc(assignments.dueAt)),
    db
      .select({
        assignmentId: submissions.assignmentId,
        studentId: submissions.studentId,
        status: submissions.status,
        submittedAt: submissions.submittedAt,
        score: submissions.score,
      })
      .from(submissions)
      .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
      .where(eq(assignments.courseId, courseId)),
    db
      .select({ quizId: quizQuestions.quizId, total: sql<number>`coalesce(sum(${quizQuestions.points}), 0)::int` })
      .from(quizQuestions)
      .innerJoin(quizzes, eq(quizQuestions.quizId, quizzes.id))
      .where(and(eq(quizzes.courseId, courseId), isNotNull(quizzes.publishedAt)))
      .groupBy(quizQuestions.quizId),
    db
      .select({
        quizId: quizAttempts.quizId,
        studentId: quizAttempts.studentId,
        best: sql<number>`max(${quizAttempts.autoScore})::int`,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .where(and(eq(quizzes.courseId, courseId), isNotNull(quizAttempts.submittedAt), isNotNull(quizzes.publishedAt)))
      .groupBy(quizAttempts.quizId, quizAttempts.studentId),
    db
      .select({ studentId: attendanceRecords.studentId, status: attendanceRecords.status })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceRecords.sessionId, attendanceSessions.id))
      .where(
        and(
          eq(attendanceSessions.courseId, courseId),
          inArray(attendanceRecords.studentId, students.map((s) => s.id)),
        ),
      ),
  ]);

  const totalByQuiz = new Map(quizTotals.map((q) => [q.quizId, q.total]));
  const asgById = new Map(asg.map((a) => [a.id, a]));
  const now = Date.now();

  return students.map((s) => {
    let pAsg = 0;
    let pQuiz = 0;
    let pAtt = 0;
    let onTime = 0;
    let late = 0;
    const handedIn = new Map<string, boolean>(); // assignmentId -> on time?

    for (const sub of subs) {
      if (sub.studentId !== s.id || !sub.submittedAt) continue;
      if (!["turned_in", "late", "returned"].includes(sub.status)) continue;
      const a = asgById.get(sub.assignmentId);
      const isOnTime = !a?.dueAt || sub.submittedAt <= a.dueAt;
      handedIn.set(sub.assignmentId, isOnTime);
      if (isOnTime) {
        onTime++;
        pAsg += 10;
      } else {
        late++;
        pAsg += 4;
      }
      if (sub.status === "returned" && sub.score != null && a && a.maxPoints > 0) {
        pAsg += Math.round((5 * Math.min(sub.score, a.maxPoints)) / a.maxPoints);
      }
    }

    let quizzesDone = 0;
    let perfectQuiz = false;
    for (const b of best) {
      if (b.studentId !== s.id) continue;
      const total = totalByQuiz.get(b.quizId);
      if (!total) continue;
      quizzesDone++;
      pQuiz += 5 + Math.round((10 * b.best) / total);
      if (b.best >= total) perfectQuiz = true;
    }

    let attended = 0;
    for (const r of attendance) {
      if (r.studentId !== s.id) continue;
      if (r.status === "present") {
        attended++;
        pAtt += 5;
      } else if (r.status === "late") {
        attended++;
        pAtt += 2;
      }
    }

    // Streak: walk back through assignments whose due date has passed (newest first);
    // count those handed in on time until one was late or missing.
    let streak = 0;
    const pastDue = asg.filter((a) => a.dueAt && a.dueAt.getTime() < now).reverse();
    for (const a of pastDue) {
      if (handedIn.get(a.id) === true) streak++;
      else break;
    }

    const badges: BadgeId[] = [];
    if (onTime + late > 0) badges.push("first_steps");
    if (onTime >= 5) badges.push("punctual");
    if (perfectQuiz) badges.push("quiz_ace");
    if (attended >= 5) badges.push("regular");
    if (onTime + late > 0 && quizzesDone > 0 && attended > 0) badges.push("all_rounder");
    if (streak >= 3) badges.push("on_fire");

    const points = pAsg + pQuiz + pAtt;
    return {
      studentId: s.id,
      fullName: s.fullName,
      studentRollNo: s.studentRollNo,
      points,
      level: Math.floor(points / POINTS_PER_LEVEL) + 1,
      levelProgress: (points % POINTS_PER_LEVEL) / POINTS_PER_LEVEL,
      breakdown: { assignments: pAsg, quizzes: pQuiz, attendance: pAtt },
      badges,
      streak,
      counts: { onTime, late, quizzes: quizzesDone, attended },
    };
  });
}

/** "Aarav Shah" -> "Aarav S." (what students see of each other on the leaderboard). */
export function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}
