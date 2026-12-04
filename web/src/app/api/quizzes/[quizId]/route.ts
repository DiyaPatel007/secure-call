// GET    /api/quizzes/:quizId   teachers: questions with answers + results; students: their view
// PUT    /api/quizzes/:quizId   teachers: replace settings and questions
// PATCH  /api/quizzes/:quizId   teachers: { published: boolean }
// DELETE /api/quizzes/:quizId   teachers
import { NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { courseEnrollments, questions, quizAttempts, quizzes, users } from "@/db/schema";
import { getCurrentUser, type SessionUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";
import {
  finishExpiredAttempts,
  loadQuizQuestions,
  notifyQuizPublished,
  quizInput,
  saveQuizQuestions,
  totalPoints,
} from "@/lib/quizzes";
import { logAudit } from "@/lib/audit";

async function load(quizId: string, user: SessionUser) {
  if (!/^[0-9a-f-]{36}$/i.test(quizId)) return null;
  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
  if (!quiz) return null;
  const access = await getCourseAccess(quiz.courseId, user);
  if (!access?.canAccess) return null;
  if (!access.canManage && !quiz.publishedAt) return null; // drafts are invisible to students
  return { quiz, access };
}

export async function GET(_req: Request, { params }: { params: Promise<{ quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { quizId } = await params;
  const found = await load(quizId, user);
  if (!found) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  const { quiz, access } = found;

  await finishExpiredAttempts(quiz.id, quiz.timeLimitMinutes);
  const qs = await loadQuizQuestions(quiz.id);
  const base = {
    id: quiz.id,
    courseId: quiz.courseId,
    title: quiz.title,
    instructionsMd: quiz.instructionsMd,
    timeLimitMinutes: quiz.timeLimitMinutes,
    maxAttempts: quiz.maxAttempts,
    dueAt: quiz.dueAt,
    publishedAt: quiz.publishedAt,
    totalPoints: totalPoints(qs),
    questionCount: qs.length,
  };

  if (access.canManage) {
    const [students, attempts] = await Promise.all([
      db
        .select({ id: users.id, fullName: users.fullName, studentRollNo: users.studentRollNo })
        .from(courseEnrollments)
        .innerJoin(users, eq(courseEnrollments.userId, users.id))
        .where(
          and(
            eq(courseEnrollments.courseId, quiz.courseId),
            eq(courseEnrollments.courseRole, "student"),
            eq(courseEnrollments.status, "active"),
          ),
        )
        .orderBy(asc(users.fullName)),
      db.select().from(quizAttempts).where(eq(quizAttempts.quizId, quiz.id)),
    ]);
    return NextResponse.json({
      role: "teacher",
      quiz: { ...base, questions: qs },
      hasAttempts: attempts.length > 0,
      results: students.map((s) => {
        const done = attempts.filter((a) => a.studentId === s.id && a.submittedAt);
        return {
          studentId: s.id,
          fullName: s.fullName,
          studentRollNo: s.studentRollNo,
          attempts: done.length,
          bestScore: done.length ? Math.max(...done.map((a) => a.autoScore ?? 0)) : null,
          lastSubmittedAt: done.length
            ? done.map((a) => a.submittedAt!).sort((a, b) => b.getTime() - a.getTime())[0]
            : null,
        };
      }),
    });
  }

  const mine = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.quizId, quiz.id), eq(quizAttempts.studentId, user.id)))
    .orderBy(asc(quizAttempts.attemptNo));
  const open = mine.find((a) => !a.submittedAt) ?? null;
  const done = mine.filter((a) => a.submittedAt);
  const now = new Date();
  const pastDue = quiz.dueAt ? now > quiz.dueAt : false;
  const attemptsLeft = Math.max(0, quiz.maxAttempts - mine.length);
  // Correct answers are shown only when the student cannot try again (no attempts left or past due).
  const reveal = done.length > 0 && !open && (attemptsLeft === 0 || pastDue);
  const last = done[done.length - 1];

  return NextResponse.json({
    role: "student",
    quiz: {
      ...base,
      // Questions are sent only while an attempt is running, or for review once answers are revealed.
      questions:
        open || reveal
          ? qs.map((q) => ({
              id: q.id,
              type: q.type,
              promptMd: q.promptMd,
              options: q.options,
              points: q.points,
              ...(reveal ? { correctIndex: q.correctIndex } : {}),
            }))
          : [],
    },
    openAttempt: open
      ? {
          id: open.id,
          startedAt: open.startedAt,
          deadline: quiz.timeLimitMinutes
            ? new Date(open.startedAt.getTime() + quiz.timeLimitMinutes * 60_000)
            : null,
          answers: open.answers ?? {},
        }
      : null,
    attempts: done.map((a) => ({ attemptNo: a.attemptNo, score: a.autoScore ?? 0, submittedAt: a.submittedAt })),
    attemptsLeft,
    pastDue,
    canStart: !open && attemptsLeft > 0 && !pastDue,
    review: reveal && last ? { answers: last.answers ?? {} } : null,
  });
}

export async function PUT(req: Request, { params }: { params: Promise<{ quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { quizId } = await params;
  const found = await load(quizId, user);
  if (!found) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  if (!found.access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = quizInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid quiz" }, { status: 400 });
  }

  const [attempt] = await db
    .select({ id: quizAttempts.id })
    .from(quizAttempts)
    .where(eq(quizAttempts.quizId, quizId))
    .limit(1);

  await db
    .update(quizzes)
    .set({
      title: parsed.data.title,
      instructionsMd: parsed.data.instructionsMd || null,
      timeLimitMinutes: parsed.data.timeLimitMinutes ?? null,
      maxAttempts: parsed.data.maxAttempts,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
    })
    .where(eq(quizzes.id, quizId));
  // Once students have answered, the questions are frozen so their scores stay valid.
  if (!attempt) await saveQuizQuestions(quizId, found.quiz.courseId, user.id, parsed.data.questions);

  return NextResponse.json({ ok: true, questionsLocked: Boolean(attempt) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { quizId } = await params;
  const found = await load(quizId, user);
  if (!found) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  if (!found.access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { published?: boolean };
  const publish = Boolean(body.published);
  if (publish && (await loadQuizQuestions(quizId)).length === 0) {
    return NextResponse.json({ error: "Add questions before publishing." }, { status: 400 });
  }
  const wasPublished = Boolean(found.quiz.publishedAt);
  const [quiz] = await db
    .update(quizzes)
    .set({ publishedAt: publish ? (found.quiz.publishedAt ?? new Date()) : null })
    .where(eq(quizzes.id, quizId))
    .returning();
  if (publish && !wasPublished) await notifyQuizPublished(quiz, found.access.course.code);
  await logAudit({ actorId: user.id, action: publish ? "quiz.publish" : "quiz.unpublish", targetType: "quiz", targetId: quizId, req });
  return NextResponse.json({ quiz });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { quizId } = await params;
  const found = await load(quizId, user);
  if (!found) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  if (!found.access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const qs = await loadQuizQuestions(quizId);
  await db.delete(quizzes).where(eq(quizzes.id, quizId));
  // The quiz's own questions (the join rows went with the quiz).
  if (qs.length) {
    await db.delete(questions).where(inArray(questions.id, qs.map((q) => q.id)));
  }
  await logAudit({ actorId: user.id, action: "quiz.delete", targetType: "quiz", targetId: quizId, metadata: { title: found.quiz.title }, req });
  return NextResponse.json({ deleted: true });
}
