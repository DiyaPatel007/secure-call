"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Clock, Plus } from "lucide-react";

type QuizRow = {
  id: string;
  title: string;
  timeLimitMinutes: number | null;
  maxAttempts: number;
  dueAt: string | null;
  publishedAt: string | null;
  questionCount: number;
  totalPoints: number;
  studentsFinished?: number;
  myAttempts?: number;
  myBestScore: number | null;
  myOpenAttempt?: boolean;
};

export function QuizList({ courseId, canManage }: { courseId: string; canManage: boolean }) {
  const [quizzes, setQuizzes] = useState<QuizRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courses/${courseId}/quizzes`)
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(data.error ?? "Could not load quizzes");
        else setQuizzes(data.quizzes);
      })
      .catch(() => !cancelled && setError("Could not load quizzes"));
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Quizzes</h2>
          <p className="text-sm text-muted">
            {canManage
              ? "Multiple-choice tests, graded automatically. Drafts are visible only to teachers."
              : "Tests from your teacher. Your score appears as soon as you submit."}
          </p>
        </div>
        {canManage && (
          <Link
            href={`/courses/${courseId}/quizzes/new`}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-sm font-semibold text-on-brand hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> New quiz
          </Link>
        )}
      </div>

      {error && <div className="text-sm text-red-500">{error}</div>}
      {quizzes === null && !error && <div className="text-sm text-muted">Loading…</div>}
      {quizzes && quizzes.length === 0 && (
        <div className="rounded-md border border-dashed border-line p-8 text-center text-sm text-muted">
          {canManage
            ? "No quizzes yet. Create one to test your class."
            : "No quizzes have been published in this course yet."}
        </div>
      )}

      <ul className="space-y-2">
        {quizzes?.map((q) => {
          const attemptsLeft = q.maxAttempts - (q.myAttempts ?? 0);
          const pastDue = q.dueAt ? new Date(q.dueAt) < new Date() : false;
          const studentAction = q.myOpenAttempt
            ? "Continue"
            : q.myAttempts && (attemptsLeft <= 0 || pastDue)
              ? "View result"
              : q.myAttempts
                ? "Try again"
                : pastDue
                  ? "View"
                  : "Start";
          return (
            <li key={q.id}>
              <Link
                href={`/courses/${courseId}/quizzes/${q.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3 hover:border-brand"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 rounded-md bg-brand-soft p-2 text-brand">
                    <ClipboardCheck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{q.title}</span>
                      {canManage && (
                        <span
                          className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            q.publishedAt ? "bg-green-500/15 text-green-600" : "bg-tile text-muted"
                          }`}
                        >
                          {q.publishedAt ? "Published" : "Draft"}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
                      <span>
                        {q.questionCount} questions · {q.totalPoints} points
                      </span>
                      {q.timeLimitMinutes && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {q.timeLimitMinutes} min
                        </span>
                      )}
                      {q.dueAt && <span>Due {new Date(q.dueAt).toLocaleString()}</span>}
                    </div>
                  </div>
                </div>
                <div className="text-right text-xs">
                  {canManage ? (
                    <span className="text-muted">{q.studentsFinished ?? 0} students finished</span>
                  ) : (
                    <div className="flex items-center gap-3">
                      {q.myBestScore !== null && (
                        <span className="font-semibold text-ink">
                          Best {q.myBestScore}/{q.totalPoints}
                        </span>
                      )}
                      <span className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink">
                        {studentAction}
                      </span>
                    </div>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
