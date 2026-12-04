"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2, Pencil, Trash2, XCircle } from "lucide-react";

type Question = {
  id: string;
  type: string;
  promptMd: string;
  options: string[];
  points: number;
  correctIndex?: number;
};

type QuizInfo = {
  id: string;
  courseId: string;
  title: string;
  instructionsMd: string | null;
  timeLimitMinutes: number | null;
  maxAttempts: number;
  dueAt: string | null;
  publishedAt: string | null;
  totalPoints: number;
  questionCount: number;
  questions: Question[];
};

type TeacherData = {
  role: "teacher";
  quiz: QuizInfo;
  hasAttempts: boolean;
  results: Array<{
    studentId: string;
    fullName: string;
    studentRollNo: string | null;
    attempts: number;
    bestScore: number | null;
    lastSubmittedAt: string | null;
  }>;
};

type StudentData = {
  role: "student";
  quiz: QuizInfo;
  openAttempt: { id: string; startedAt: string; deadline: string | null; answers: Record<string, number> } | null;
  attempts: Array<{ attemptNo: number; score: number; submittedAt: string }>;
  attemptsLeft: number;
  pastDue: boolean;
  canStart: boolean;
  review: { answers: Record<string, number> } | null;
};

export function QuizView({ quizId }: { quizId: string }) {
  const [data, setData] = useState<TeacherData | StudentData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/quizzes/${quizId}`);
    const d = await res.json();
    if (!res.ok) setError(d.error ?? "Could not load the quiz");
    else setData(d);
  }, [quizId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void load();
  }, [load]);

  if (error) return <div className="text-sm text-red-500">{error}</div>;
  if (!data) return <div className="text-sm text-muted">Loading quiz…</div>;
  return data.role === "teacher" ? <TeacherView data={data} reload={load} /> : <StudentView data={data} reload={load} />;
}

function Header({ quiz }: { quiz: QuizInfo }) {
  return (
    <div className="space-y-1">
      <Link href={`/courses/${quiz.courseId}/quizzes`} className="text-xs font-medium text-brand hover:underline">
        ← All quizzes
      </Link>
      <h2 className="text-xl font-semibold text-ink">{quiz.title}</h2>
      <div className="flex flex-wrap gap-x-4 text-xs text-muted">
        <span>
          {quiz.questionCount} questions · {quiz.totalPoints} points
        </span>
        {quiz.timeLimitMinutes && (
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> {quiz.timeLimitMinutes} minutes
          </span>
        )}
        <span>
          {quiz.maxAttempts} attempt{quiz.maxAttempts > 1 ? "s" : ""} allowed
        </span>
        {quiz.dueAt && <span>Due {new Date(quiz.dueAt).toLocaleString()}</span>}
      </div>
      {quiz.instructionsMd && <p className="whitespace-pre-wrap pt-1 text-sm text-ink/90">{quiz.instructionsMd}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- teacher */

function TeacherView({ data, reload }: { data: TeacherData; reload: () => Promise<void> }) {
  const router = useRouter();
  const { quiz } = data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setPublished(published: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/quizzes/${quiz.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ published }),
    });
    if (!res.ok) setError((await res.json()).error ?? "Could not change the quiz");
    await reload();
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm("Delete this quiz and all students' answers? This cannot be undone.")) return;
    const res = await fetch(`/api/quizzes/${quiz.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push(`/courses/${quiz.courseId}/quizzes`);
      router.refresh();
    }
  }

  const finished = data.results.filter((r) => r.bestScore !== null);
  const average = finished.length
    ? Math.round((finished.reduce((s, r) => s + (r.bestScore ?? 0), 0) / finished.length) * 10) / 10
    : null;

  function downloadCsv() {
    const rows = [["Name", "Roll no", "Attempts", "Best score", "Out of"]];
    for (const r of data.results) {
      rows.push([r.fullName, r.studentRollNo ?? "", String(r.attempts), r.bestScore === null ? "" : String(r.bestScore), String(quiz.totalPoints)]);
    }
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${quiz.title.replace(/[^\w -]+/g, "_")} results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Header quiz={quiz} />
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-sm px-2 py-1 text-[11px] font-bold uppercase ${
              quiz.publishedAt ? "bg-green-500/15 text-green-600" : "bg-tile text-muted"
            }`}
          >
            {quiz.publishedAt ? "Published" : "Draft"}
          </span>
          <Link
            href={`/courses/${quiz.courseId}/quizzes/${quiz.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm font-medium text-ink hover:border-brand"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={() => setPublished(!quiz.publishedAt)}
            className="rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
          >
            {quiz.publishedAt ? "Unpublish" : "Publish to students"}
          </button>
          <button
            type="button"
            onClick={remove}
            className="rounded-md p-2 text-muted hover:bg-tile hover:text-red-500"
            aria-label="Delete quiz"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && <div className="text-sm text-red-500">{error}</div>}

      <section className="space-y-3 rounded-md border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">
            Results <span className="font-normal text-muted">· {finished.length} of {data.results.length} students finished{average !== null ? ` · average ${average}/${quiz.totalPoints}` : ""}</span>
          </h3>
          {data.results.length > 0 && (
            <button type="button" onClick={downloadCsv} className="text-xs font-medium text-brand hover:underline">
              Download CSV
            </button>
          )}
        </div>
        {data.results.length === 0 ? (
          <p className="text-sm text-muted">No students are enrolled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="py-2 pr-3 font-semibold">Student</th>
                  <th className="py-2 pr-3 font-semibold">Attempts</th>
                  <th className="py-2 pr-3 font-semibold">Best score</th>
                  <th className="py-2 font-semibold">Last submitted</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((r) => (
                  <tr key={r.studentId} className="border-b border-line/60">
                    <td className="py-2 pr-3 text-ink">
                      {r.fullName}
                      {r.studentRollNo && <span className="ml-2 font-mono text-xs text-muted">{r.studentRollNo}</span>}
                    </td>
                    <td className="py-2 pr-3 text-ink">{r.attempts}</td>
                    <td className="py-2 pr-3 font-semibold text-ink">
                      {r.bestScore === null ? <span className="font-normal text-muted">—</span> : `${r.bestScore}/${quiz.totalPoints}`}
                    </td>
                    <td className="py-2 text-xs text-muted">
                      {r.lastSubmittedAt ? new Date(r.lastSubmittedAt).toLocaleString() : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-ink">Questions and answers</h3>
        {quiz.questions.map((q, i) => (
          <QuestionCard key={q.id} index={i} q={q} chosen={undefined} correctIndex={q.correctIndex} />
        ))}
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- student */

function StudentView({ data, reload }: { data: StudentData; reload: () => Promise<void> }) {
  const { quiz, openAttempt } = data;
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; total: number; timeUp: boolean } | null>(null);

  async function start() {
    setStarting(true);
    setError(null);
    const res = await fetch(`/api/quizzes/${quiz.id}/attempts`, { method: "POST" });
    if (!res.ok) setError((await res.json()).error ?? "Could not start the quiz");
    await reload();
    setStarting(false);
  }

  if (openAttempt) {
    return (
      <AttemptForm
        quiz={quiz}
        attempt={openAttempt}
        onSubmitted={async (r) => {
          setResult(r);
          await reload();
        }}
      />
    );
  }

  const best = data.attempts.length ? Math.max(...data.attempts.map((a) => a.score)) : null;

  return (
    <div className="space-y-5">
      <Header quiz={quiz} />

      {result && (
        <div className="rounded-md border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm text-ink">
          <span className="font-semibold">
            Submitted. Your score: {result.score}/{result.total}
          </span>
          {result.timeUp && <span className="ml-1">(time ran out, so the answers saved before the limit were graded)</span>}
        </div>
      )}

      {data.attempts.length > 0 && (
        <section className="space-y-2 rounded-md border border-line bg-surface p-5">
          <h3 className="text-sm font-semibold text-ink">Your attempts</h3>
          <ul className="space-y-1 text-sm">
            {data.attempts.map((a) => (
              <li key={a.attemptNo} className="flex justify-between gap-3 text-ink">
                <span>
                  Attempt {a.attemptNo} <span className="text-xs text-muted">{new Date(a.submittedAt).toLocaleString()}</span>
                </span>
                <span className="font-semibold">
                  {a.score}/{quiz.totalPoints}
                </span>
              </li>
            ))}
          </ul>
          {best !== null && <p className="text-xs text-muted">Your best score counts: {best}/{quiz.totalPoints}.</p>}
        </section>
      )}

      {error && <div className="text-sm text-red-500">{error}</div>}

      {data.canStart ? (
        <div className="space-y-2 rounded-md border border-line bg-surface p-5">
          <p className="text-sm text-ink">
            {data.attempts.length ? `You have ${data.attemptsLeft} attempt${data.attemptsLeft > 1 ? "s" : ""} left.` : "Ready when you are."}
            {quiz.timeLimitMinutes ? ` The timer (${quiz.timeLimitMinutes} minutes) starts when you press Start and keeps running if you leave the page.` : ""}
          </p>
          <button
            type="button"
            disabled={starting}
            onClick={start}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-5 py-2 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
          >
            {starting && <Loader2 className="h-4 w-4 animate-spin" />}
            {data.attempts.length ? "Try again" : "Start quiz"}
          </button>
        </div>
      ) : (
        !data.review && (
          <p className="text-sm text-muted">
            {data.pastDue && data.attempts.length === 0 ? "This quiz is past its due date." : "No attempts left."}
          </p>
        )
      )}

      {data.review && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">Review of your last attempt</h3>
          {quiz.questions.map((q, i) => (
            <QuestionCard key={q.id} index={i} q={q} chosen={data.review!.answers[q.id]} correctIndex={q.correctIndex} />
          ))}
        </section>
      )}
    </div>
  );
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function AttemptForm({
  quiz,
  attempt,
  onSubmitted,
}: {
  quiz: QuizInfo;
  attempt: NonNullable<StudentData["openAttempt"]>;
  onSubmitted: (r: { score: number; total: number; timeUp: boolean }) => Promise<void>;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>(attempt.answers ?? {});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const answersRef = useRef(answers);
  const submittedRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback(
    async (submit: boolean) => {
      const res = await fetch(`/api/quiz-attempts/${attempt.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answersRef.current, submit }),
      });
      return { ok: res.ok, data: await res.json().catch(() => ({})) };
    },
    [attempt.id],
  );

  const submit = useCallback(
    async (auto: boolean) => {
      if (submittedRef.current) return;
      if (!auto) {
        const unanswered = quiz.questions.filter((q) => answersRef.current[q.id] === undefined).length;
        const msg = unanswered
          ? `${unanswered} question${unanswered > 1 ? "s are" : " is"} unanswered. Submit anyway?`
          : "Submit your answers? You cannot change them afterwards.";
        if (!window.confirm(msg)) return;
      }
      submittedRef.current = true;
      setSubmitting(true);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const { ok, data } = await send(true);
      if (!ok) {
        submittedRef.current = false;
        setSubmitting(false);
        setError(data.error ?? "Could not submit. Check your connection and try again.");
        return;
      }
      await onSubmitted({ score: data.score, total: data.total, timeUp: Boolean(data.timeUp) });
    },
    [quiz.questions, send, onSubmitted],
  );

  // Countdown; submits automatically when time runs out.
  useEffect(() => {
    if (!attempt.deadline) return;
    const deadline = new Date(attempt.deadline).getTime();
    const tick = () => {
      const left = deadline - Date.now();
      setRemaining(left);
      if (left <= 0) void submit(true);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [attempt.deadline, submit]);

  function choose(questionId: string, index: number) {
    const next = { ...answersRef.current, [questionId]: index };
    answersRef.current = next;
    setAnswers(next);
    // Save progress a moment after the last click, so a reload or lost tab keeps the answers.
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void send(false), 800);
  }

  const answered = quiz.questions.filter((q) => answers[q.id] !== undefined).length;

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/95 px-1 py-3 backdrop-blur">
        <div>
          <h2 className="text-lg font-semibold text-ink">{quiz.title}</h2>
          <p className="text-xs text-muted">
            {answered} of {quiz.questions.length} answered · answers are saved as you go
          </p>
        </div>
        {remaining !== null && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-sm font-bold ${
              remaining < 60_000 ? "bg-red-500/15 text-red-600" : "bg-tile text-ink"
            }`}
            aria-live="polite"
          >
            <Clock className="h-4 w-4" /> {formatClock(remaining)}
          </span>
        )}
      </div>

      {quiz.questions.map((q, i) => (
        <fieldset key={q.id} className="space-y-3 rounded-md border border-line bg-surface p-5">
          <legend className="sr-only">Question {i + 1}</legend>
          <div className="flex justify-between gap-3">
            <p className="whitespace-pre-wrap text-sm font-medium text-ink">
              <span className="mr-1 text-muted">{i + 1}.</span>
              {q.promptMd}
            </p>
            <span className="shrink-0 text-xs text-muted">
              {q.points} pt{q.points > 1 ? "s" : ""}
            </span>
          </div>
          <div className="space-y-2">
            {q.options.map((opt, oi) => (
              <label
                key={oi}
                className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm ${
                  answers[q.id] === oi ? "border-brand bg-brand-soft text-ink" : "border-line text-ink hover:bg-tile"
                }`}
              >
                <input
                  type="radio"
                  name={q.id}
                  checked={answers[q.id] === oi}
                  onChange={() => choose(q.id, oi)}
                  className="h-4 w-4 accent-[var(--color-brand)]"
                />
                {opt}
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      {error && <div className="text-sm text-red-500">{error}</div>}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={submitting}
          onClick={() => submit(false)}
          className="inline-flex items-center gap-1.5 rounded-md bg-brand px-6 py-2.5 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Submit answers
        </button>
      </div>
    </div>
  );
}

function QuestionCard({
  index,
  q,
  chosen,
  correctIndex,
}: {
  index: number;
  q: Question;
  chosen: number | undefined;
  correctIndex: number | undefined;
}) {
  return (
    <div className="space-y-2 rounded-md border border-line bg-surface p-4">
      <div className="flex justify-between gap-3">
        <p className="whitespace-pre-wrap text-sm font-medium text-ink">
          <span className="mr-1 text-muted">{index + 1}.</span>
          {q.promptMd}
        </p>
        <span className="shrink-0 text-xs text-muted">
          {q.points} pt{q.points > 1 ? "s" : ""}
        </span>
      </div>
      <ul className="space-y-1">
        {q.options.map((opt, oi) => {
          const isCorrect = oi === correctIndex;
          const isChosen = oi === chosen;
          return (
            <li
              key={oi}
              className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                isCorrect ? "bg-green-500/10 text-ink" : isChosen ? "bg-red-500/10 text-ink" : "text-ink/80"
              }`}
            >
              {isCorrect ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
              ) : isChosen ? (
                <XCircle className="h-4 w-4 shrink-0 text-red-500" />
              ) : (
                <span className="h-4 w-4 shrink-0" />
              )}
              <span>{opt}</span>
              {isChosen && <span className="text-xs text-muted">(your answer)</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
