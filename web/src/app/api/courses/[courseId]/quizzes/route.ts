// GET  /api/courses/:courseId/quizzes   list (students: published quizzes + their attempts)
// POST /api/courses/:courseId/quizzes   create a quiz (teachers); { ...quiz, publish?: boolean }
import { NextResponse } from "next/server";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { quizAttempts, quizQuestions, quizzes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";
import { notifyQuizPublished, quizInput, saveQuizQuestions } from "@/lib/quizzes";
import { logAudit } from "@/lib/audit";

export async function GET(_req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const list = await db
    .select()
    .from(quizzes)
    .where(
      access.canManage
        ? eq(quizzes.courseId, courseId)
        : and(eq(quizzes.courseId, courseId), isNotNull(quizzes.publishedAt)),
    )
    .orderBy(desc(quizzes.createdAt));

  const ids = list.map((q) => q.id);
  const [counts, attempts] = await Promise.all([
    ids.length
      ? db
          .select({
            quizId: quizQuestions.quizId,
            questions: sql<number>`count(*)::int`,
            points: sql<number>`coalesce(sum(${quizQuestions.points}), 0)::int`,
          })
          .from(quizQuestions)
          .where(inArray(quizQuestions.quizId, ids))
          .groupBy(quizQuestions.quizId)
      : [],
    ids.length
      ? db
          .select({
            quizId: quizAttempts.quizId,
            studentId: quizAttempts.studentId,
            submittedAt: quizAttempts.submittedAt,
            autoScore: quizAttempts.autoScore,
          })
          .from(quizAttempts)
          .where(
            access.canManage
              ? inArray(quizAttempts.quizId, ids)
              : and(inArray(quizAttempts.quizId, ids), eq(quizAttempts.studentId, user.id)),
          )
      : [],
  ]);

  return NextResponse.json({
    quizzes: list.map((q) => {
      const c = counts.find((x) => x.quizId === q.id);
      const mine = attempts.filter((a) => a.quizId === q.id);
      const done = mine.filter((a) => a.submittedAt);
      return {
        id: q.id,
        title: q.title,
        instructionsMd: q.instructionsMd,
        timeLimitMinutes: q.timeLimitMinutes,
        maxAttempts: q.maxAttempts,
        dueAt: q.dueAt,
        publishedAt: q.publishedAt,
        questionCount: c?.questions ?? 0,
        totalPoints: c?.points ?? 0,
        // Teachers: how many students finished. Students: their attempts and best score.
        studentsFinished: access.canManage ? new Set(done.map((a) => a.studentId)).size : undefined,
        myAttempts: access.canManage ? undefined : mine.length,
        myBestScore: access.canManage || done.length === 0 ? null : Math.max(...done.map((a) => a.autoScore ?? 0)),
        myOpenAttempt: access.canManage ? undefined : mine.some((a) => !a.submittedAt),
      };
    }),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canManage) return NextResponse.json({ error: "Only teachers can create quizzes." }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = quizInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid quiz" }, { status: 400 });
  }
  const publish = Boolean((body as { publish?: boolean })?.publish);

  const [quiz] = await db
    .insert(quizzes)
    .values({
      courseId,
      title: parsed.data.title,
      instructionsMd: parsed.data.instructionsMd || null,
      timeLimitMinutes: parsed.data.timeLimitMinutes ?? null,
      maxAttempts: parsed.data.maxAttempts,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
      publishedAt: publish ? new Date() : null,
      createdBy: user.id,
    })
    .returning();
  await saveQuizQuestions(quiz.id, courseId, user.id, parsed.data.questions);
  if (publish) await notifyQuizPublished(quiz, access.course.code);
  await logAudit({ actorId: user.id, action: "quiz.create", targetType: "quiz", targetId: quiz.id, metadata: { courseId, title: quiz.title, published: publish }, req });

  return NextResponse.json({ quiz }, { status: 201 });
}
