// POST /api/quizzes/:quizId/attempts   a student starts (or resumes) an attempt
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { quizAttempts, quizzes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { finishExpiredAttempts } from "@/lib/quizzes";

export async function POST(_req: Request, { params }: { params: Promise<{ quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { quizId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(quizId)) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });

  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
  if (!quiz || !quiz.publishedAt) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  const access = await getCourseAccess(quiz.courseId, user);
  if (!access?.canAccess) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  if (access.canManage) return NextResponse.json({ error: "Teachers can preview, not take, a quiz." }, { status: 403 });

  await finishExpiredAttempts(quiz.id, quiz.timeLimitMinutes);
  const mine = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.quizId, quiz.id), eq(quizAttempts.studentId, user.id)));

  const open = mine.find((a) => !a.submittedAt);
  if (open) return NextResponse.json({ attemptId: open.id });

  if (quiz.dueAt && new Date() > quiz.dueAt) {
    return NextResponse.json({ error: "This quiz is past its due date." }, { status: 409 });
  }
  if (mine.length >= quiz.maxAttempts) {
    return NextResponse.json({ error: "You have used all your attempts." }, { status: 409 });
  }

  const [attempt] = await db
    .insert(quizAttempts)
    .values({ quizId: quiz.id, studentId: user.id, attemptNo: mine.length + 1, answers: {} })
    .returning({ id: quizAttempts.id });
  return NextResponse.json({ attemptId: attempt.id }, { status: 201 });
}
