import "server-only";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  attendanceRecords,
  attendanceSessions,
  courseEnrollments,
  quizAttempts,
  quizzes,
  submissions,
  users,
} from "@/db/schema";
import { loadQuizQuestions } from "@/lib/quizzes";

// Course analytics for teachers: how the class is doing on assignments, quizzes and attendance,
// and which students may need help. Everything is worked out from existing records on request.

/** A student is flagged when any of these is true. */
export const RISK_RULES = {
  missingAssignments: 2, // past-due assignments not handed in
  attendancePct: 75, // below this share of classes attended
  scorePct: 40, // average grade or quiz score below this
};

const HANDED_IN = new Set(["turned_in", "late", "returned"]);

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : null);
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export type AssignmentStat = {
  id: string;
  title: string;
  dueAt: Date | null;
  pastDue: boolean;
  handedIn: number;
  late: number;
  missing: number;
  graded: number;
  avgScorePct: number | null;
};

export type QuizStat = {
  id: string;
  title: string;
  attempted: number;
  avgBestPct: number | null;
  hardestQuestion: { prompt: string; correctPct: number } | null;
};

export type SessionStat = {
  id: string;
  title: string;
  startedAt: Date;
  live: boolean;
  present: number;
  late: number;
  absent: number;
  notMarked: number;
  avgMinutes: number | null;
};

export type StudentStat = {
  id: string;
  fullName: string;
  studentRollNo: string | null;
  handedIn: number;
  onTime: number;
  missing: number;
  avgGradePct: number | null;
  quizAvgPct: number | null;
  attendancePct: number | null;
  flags: string[];
};

export type CourseAnalytics = {
  studentCount: number;
  summary: {
    handedInPct: number | null; // of past-due work
    onTimePct: number | null; // of work handed in
    avgGradePct: number | null;
    quizAvgPct: number | null;
    attendancePct: number | null;
    needAttention: number;
  };
  assignments: AssignmentStat[];
  quizzes: QuizStat[];
  sessions: SessionStat[];
  students: StudentStat[];
};

export async function courseAnalytics(courseId: string): Promise<CourseAnalytics> {
  const now = Date.now();
  const studentRows = await db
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
  const studentIds = new Set(studentRows.map((s) => s.id));
  const n = studentRows.length;

  const [asg, subs, quizRows, sessions] = await Promise.all([
    db
      .select({ id: assignments.id, title: assignments.title, dueAt: assignments.dueAt, maxPoints: assignments.maxPoints })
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
      .select({ id: quizzes.id, title: quizzes.title })
      .from(quizzes)
      .where(and(eq(quizzes.courseId, courseId), isNotNull(quizzes.publishedAt)))
      .orderBy(asc(quizzes.createdAt)),
    db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.courseId, courseId))
      .orderBy(asc(attendanceSessions.startedAt)),
  ]);

  const [attempts, records, questionsByQuiz] = await Promise.all([
    quizRows.length
      ? db
          .select({
            quizId: quizAttempts.quizId,
            studentId: quizAttempts.studentId,
            score: quizAttempts.autoScore,
            answers: quizAttempts.answers,
          })
          .from(quizAttempts)
          .where(and(inArray(quizAttempts.quizId, quizRows.map((q) => q.id)), isNotNull(quizAttempts.submittedAt)))
      : Promise.resolve([]),
    sessions.length
      ? db
          .select()
          .from(attendanceRecords)
          .where(inArray(attendanceRecords.sessionId, sessions.map((s) => s.id)))
      : Promise.resolve([]),
    Promise.all(quizRows.map(async (q) => [q.id, await loadQuizQuestions(q.id)] as const)).then((e) => new Map(e)),
  ]);

  // ----- assignments -----
  const subByKey = new Map(subs.filter((s) => studentIds.has(s.studentId)).map((s) => [`${s.assignmentId}:${s.studentId}`, s]));
  const assignmentStats: AssignmentStat[] = asg.map((a) => {
    const pastDue = Boolean(a.dueAt && a.dueAt.getTime() < now);
    let handedIn = 0, late = 0, missing = 0;
    const scores: number[] = [];
    for (const s of studentRows) {
      const sub = subByKey.get(`${a.id}:${s.id}`);
      if (sub && HANDED_IN.has(sub.status) && sub.submittedAt) {
        handedIn++;
        if (a.dueAt && sub.submittedAt > a.dueAt) late++;
        if (sub.status === "returned" && sub.score != null && a.maxPoints > 0) scores.push((100 * sub.score) / a.maxPoints);
      } else if (pastDue && sub?.status !== "excused") {
        missing++;
      }
    }
    return { id: a.id, title: a.title, dueAt: a.dueAt, pastDue, handedIn, late, missing, graded: scores.length, avgScorePct: avg(scores) };
  });

  // ----- quizzes -----
  const totalByQuiz = new Map([...questionsByQuiz].map(([id, qs]) => [id, qs.reduce((t, q) => t + q.points, 0)]));
  const bestPct = new Map<string, number>(); // quizId:studentId -> best %
  for (const at of attempts) {
    if (!studentIds.has(at.studentId)) continue;
    const total = totalByQuiz.get(at.quizId) ?? 0;
    if (!total) continue;
    const p = (100 * (at.score ?? 0)) / total;
    const key = `${at.quizId}:${at.studentId}`;
    bestPct.set(key, Math.max(bestPct.get(key) ?? 0, p));
  }
  const quizStats: QuizStat[] = quizRows.map((q) => {
    const qs = questionsByQuiz.get(q.id) ?? [];
    const best = studentRows.map((s) => bestPct.get(`${q.id}:${s.id}`)).filter((x): x is number => x !== undefined);
    const mine = attempts.filter((a) => a.quizId === q.id && studentIds.has(a.studentId));
    let hardest: QuizStat["hardestQuestion"] = null;
    if (mine.length) {
      for (const question of qs) {
        const right = mine.filter((a) => (a.answers ?? {})[question.id] === question.correctIndex).length;
        const correctPct = Math.round((100 * right) / mine.length);
        if (!hardest || correctPct < hardest.correctPct) hardest = { prompt: question.promptMd, correctPct };
      }
    }
    return { id: q.id, title: q.title, attempted: best.length, avgBestPct: avg(best), hardestQuestion: hardest };
  });

  // ----- attendance -----
  const recByKey = new Map(records.map((r) => [`${r.sessionId}:${r.studentId}`, r]));
  const sessionStats: SessionStat[] = sessions.map((s) => {
    let present = 0, late = 0, absent = 0, notMarked = 0;
    const minutes: number[] = [];
    for (const st of studentRows) {
      const r = recByKey.get(`${s.id}:${st.id}`);
      if (!r) notMarked++;
      else if (r.status === "present") present++;
      else if (r.status === "late") late++;
      else absent++;
      if (r?.joinedAt) minutes.push(r.durationSeconds / 60);
    }
    return {
      id: s.id,
      title: s.title,
      startedAt: s.startedAt,
      live: s.mode === "live_e2ee",
      present,
      late,
      absent,
      notMarked,
      avgMinutes: avg(minutes),
    };
  });

  // ----- students -----
  const studentStats: StudentStat[] = studentRows.map((s) => {
    let handedIn = 0, onTime = 0, missing = 0;
    const grades: number[] = [];
    for (const a of asg) {
      const sub = subByKey.get(`${a.id}:${s.id}`);
      const pastDue = Boolean(a.dueAt && a.dueAt.getTime() < now);
      if (sub && HANDED_IN.has(sub.status) && sub.submittedAt) {
        handedIn++;
        if (!a.dueAt || sub.submittedAt <= a.dueAt) onTime++;
        if (sub.status === "returned" && sub.score != null && a.maxPoints > 0) grades.push((100 * sub.score) / a.maxPoints);
      } else if (pastDue && sub?.status !== "excused") {
        missing++;
      }
    }
    const quizScores = quizRows.map((q) => bestPct.get(`${q.id}:${s.id}`)).filter((x): x is number => x !== undefined);
    const attended = sessions.filter((se) => {
      const st = recByKey.get(`${se.id}:${s.id}`)?.status;
      return st === "present" || st === "late";
    }).length;

    const avgGradePct = avg(grades);
    const quizAvgPct = avg(quizScores);
    const attendancePct = pct(attended, sessions.length);
    const flags: string[] = [];
    if (missing >= RISK_RULES.missingAssignments) flags.push(`${missing} assignments missing`);
    if (attendancePct !== null && attendancePct < RISK_RULES.attendancePct) flags.push(`attendance ${attendancePct}%`);
    if (avgGradePct !== null && avgGradePct < RISK_RULES.scorePct) flags.push(`grades ${avgGradePct}%`);
    if (quizAvgPct !== null && quizAvgPct < RISK_RULES.scorePct) flags.push(`quizzes ${quizAvgPct}%`);

    return { id: s.id, fullName: s.fullName, studentRollNo: s.studentRollNo, handedIn, onTime, missing, avgGradePct, quizAvgPct, attendancePct, flags };
  });

  // ----- summary -----
  const pastDueSlots = assignmentStats.filter((a) => a.pastDue).length * n;
  const pastDueHandedIn = assignmentStats.filter((a) => a.pastDue).reduce((t, a) => t + a.handedIn, 0);
  const allHandedIn = assignmentStats.reduce((t, a) => t + a.handedIn, 0);
  const allLate = assignmentStats.reduce((t, a) => t + a.late, 0);
  const attendedSlots = sessionStats.reduce((t, s) => t + s.present + s.late, 0);

  return {
    studentCount: n,
    summary: {
      handedInPct: pct(pastDueHandedIn, pastDueSlots),
      onTimePct: pct(allHandedIn - allLate, allHandedIn),
      avgGradePct: avg(studentStats.map((s) => s.avgGradePct).filter((x): x is number => x !== null)),
      quizAvgPct: avg(studentStats.map((s) => s.quizAvgPct).filter((x): x is number => x !== null)),
      attendancePct: pct(attendedSlots, sessions.length * n),
      needAttention: studentStats.filter((s) => s.flags.length > 0).length,
    },
    assignments: assignmentStats,
    quizzes: quizStats,
    sessions: sessionStats,
    students: studentStats,
  };
}
