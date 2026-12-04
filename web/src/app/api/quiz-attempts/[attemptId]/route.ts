// POST /api/quiz-attempts/:attemptId   { answers: { questionId: optionIndex }, submit?: boolean }
// Saves the student's answers while they work (so a reload loses nothing) and, with
// submit: true, grades the attempt.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { quizAttempts, quizzes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { gradeAnswers, loadQuizQuestions } from "@/lib/quizzes";

const bodySchema = z.object({
  answers: z.record(z.string(), z.number().int().min(0).max(10)).default({}),
  submit: z.boolean().default(false),
});

// A little slack for slow networks when the timer runs out.
const GRACE_MS = 60_000;

export async function POST(req: Request, { params }: { params: Promise<{ attemptId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { attemptId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) return NextResponse.json({ error: "Attempt not found" }, { status: 404 });

  const [attempt] = await db.select().from(quizAttempts).where(eq(quizAttempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }
  if (attempt.submittedAt) return NextResponse.json({ error: "This attempt was already submitted." }, { status: 409 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid answers" }, { status: 400 });

  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId)).limit(1);
  const qs = await loadQuizQuestions(attempt.quizId);
  const valid = new Set(qs.map((q) => q.id));
  const incoming = Object.fromEntries(Object.entries(parsed.data.answers).filter(([id]) => valid.has(id)));

  const deadline = quiz?.timeLimitMinutes
    ? attempt.startedAt.getTime() + quiz.timeLimitMinutes * 60_000 + GRACE_MS
    : null;
  const timeUp = deadline !== null && Date.now() > deadline;

  // After the time limit, new answers are ignored; the attempt is graded with what was saved.
  const answers = timeUp ? (attempt.answers ?? {}) : incoming;

  if (!parsed.data.submit && !timeUp) {
    await db.update(quizAttempts).set({ answers }).where(eq(quizAttempts.id, attempt.id));
    return NextResponse.json({ saved: true });
  }

  const { score, total } = gradeAnswers(qs, answers);
  await db
    .update(quizAttempts)
    .set({ answers, autoScore: score, submittedAt: timeUp && deadline ? new Date(deadline) : new Date() })
    .where(eq(quizAttempts.id, attempt.id));
  return NextResponse.json({ submitted: true, score, total, timeUp });
}
