import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  courseEnrollments,
  notifications,
  questionCategories,
  questions,
  quizAttempts,
  quizQuestions,
  quizzes,
} from "@/db/schema";

// Quizzes: multiple-choice and true/false questions, graded automatically.
// Each question has a list of options and the index of the correct one.

export const questionInput = z
  .object({
    type: z.enum(["mcq_single", "true_false"]).default("mcq_single"),
    promptMd: z.string().trim().min(1, "Every question needs text").max(2000),
    options: z.array(z.string().trim().min(1, "Options cannot be empty").max(300)).min(2).max(6),
    correctIndex: z.number().int().min(0),
    points: z.number().int().min(1).max(100).default(1),
  })
  .refine((q) => q.correctIndex < q.options.length, { message: "Mark one option as correct" });

export const quizInput = z.object({
  title: z.string().trim().min(2).max(160),
  instructionsMd: z.string().trim().max(4000).optional().nullable(),
  timeLimitMinutes: z.number().int().min(1).max(300).optional().nullable(),
  maxAttempts: z.number().int().min(1).max(10).default(1),
  dueAt: z.string().datetime().optional().nullable(),
  questions: z.array(questionInput).min(1, "Add at least one question").max(100),
});

export type QuestionInput = z.infer<typeof questionInput>;

export type QuizQuestion = {
  id: string;
  type: string;
  promptMd: string;
  options: string[];
  correctIndex: number;
  points: number;
};

/** Questions of a quiz, in order, including the correct answers (server side only). */
export async function loadQuizQuestions(quizId: string): Promise<QuizQuestion[]> {
  const rows = await db
    .select({
      id: questions.id,
      type: questions.type,
      promptMd: questions.promptMd,
      options: questions.options,
      correctAnswer: questions.correctAnswer,
      points: quizQuestions.points,
    })
    .from(quizQuestions)
    .innerJoin(questions, eq(quizQuestions.questionId, questions.id))
    .where(eq(quizQuestions.quizId, quizId))
    .orderBy(asc(quizQuestions.position));
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    promptMd: r.promptMd,
    options: r.options ?? [],
    correctIndex: typeof r.correctAnswer === "number" ? r.correctAnswer : -1,
    points: r.points,
  }));
}

/** Replaces all questions of a quiz. */
export async function saveQuizQuestions(
  quizId: string,
  courseId: string,
  authorId: string,
  list: QuestionInput[],
): Promise<void> {
  const old = await db
    .select({ id: quizQuestions.questionId })
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, quizId));
  if (old.length > 0) {
    await db.delete(questions).where(inArray(questions.id, old.map((o) => o.id)));
  }

  // Questions live in a per-course question bank category (created on first use).
  let [cat] = await db
    .select({ id: questionCategories.id })
    .from(questionCategories)
    .where(and(eq(questionCategories.courseId, courseId), eq(questionCategories.name, "Quiz questions")))
    .limit(1);
  if (!cat) {
    [cat] = await db
      .insert(questionCategories)
      .values({ courseId, name: "Quiz questions" })
      .returning({ id: questionCategories.id });
  }

  for (const [position, q] of list.entries()) {
    const [row] = await db
      .insert(questions)
      .values({
        categoryId: cat.id,
        authorId,
        type: q.type,
        promptMd: q.promptMd,
        options: q.type === "true_false" ? ["True", "False"] : q.options,
        correctAnswer: q.correctIndex,
        defaultPoints: q.points,
      })
      .returning({ id: questions.id });
    await db.insert(quizQuestions).values({ quizId, questionId: row.id, position, points: q.points });
  }
}

/** Scores answers ({ questionId: chosen option index }). */
export function gradeAnswers(qs: QuizQuestion[], answers: Record<string, unknown>) {
  let score = 0;
  let total = 0;
  for (const q of qs) {
    total += q.points;
    if (answers[q.id] === q.correctIndex) score += q.points;
  }
  return { score, total };
}

export function totalPoints(qs: QuizQuestion[]): number {
  return qs.reduce((s, q) => s + q.points, 0);
}

/** Finishes attempts whose time ran out without being submitted (browser closed). */
export async function finishExpiredAttempts(quizId: string, timeLimitMinutes: number | null) {
  if (!timeLimitMinutes) return;
  const open = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.quizId, quizId), isNull(quizAttempts.submittedAt)));
  if (open.length === 0) return;
  const qs = await loadQuizQuestions(quizId);
  const now = Date.now();
  for (const a of open) {
    const deadline = a.startedAt.getTime() + (timeLimitMinutes * 60 + 60) * 1000;
    if (now > deadline) {
      const { score } = gradeAnswers(qs, a.answers ?? {});
      await db
        .update(quizAttempts)
        .set({ submittedAt: new Date(deadline), autoScore: score })
        .where(eq(quizAttempts.id, a.id));
    }
  }
}

/** Tells every enrolled student about a newly published quiz. */
export async function notifyQuizPublished(quiz: typeof quizzes.$inferSelect, courseCode: string) {
  const students = await db
    .select({ userId: courseEnrollments.userId })
    .from(courseEnrollments)
    .where(
      and(
        eq(courseEnrollments.courseId, quiz.courseId),
        eq(courseEnrollments.courseRole, "student"),
        eq(courseEnrollments.status, "active"),
      ),
    );
  if (students.length === 0) return;
  await db.insert(notifications).values(
    students.map((s) => ({
      userId: s.userId,
      courseId: quiz.courseId,
      type: "quiz_published",
      title: `${courseCode}: New quiz — ${quiz.title}`,
      body: quiz.dueAt ? `Due ${quiz.dueAt.toLocaleString()}` : null,
      href: `/courses/${quiz.courseId}/quizzes/${quiz.id}`,
    })),
  );
}
