"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";

type EditQuestion = {
  key: string;
  type: "mcq_single" | "true_false";
  promptMd: string;
  options: string[];
  correctIndex: number;
  points: number;
};

let counter = 0;
const newKey = () => `q${Date.now()}-${counter++}`;

function blankMcq(): EditQuestion {
  return { key: newKey(), type: "mcq_single", promptMd: "", options: ["", "", "", ""], correctIndex: 0, points: 1 };
}
function blankTrueFalse(): EditQuestion {
  return { key: newKey(), type: "true_false", promptMd: "", options: ["True", "False"], correctIndex: 0, points: 1 };
}

/** datetime-local value from an ISO date, in the browser's time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const field = "w-full rounded-md border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none";

export function QuizEditor({ courseId, quizId }: { courseId: string; quizId?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(Boolean(quizId));
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [timeLimit, setTimeLimit] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [dueAt, setDueAt] = useState("");
  const [questions, setQuestions] = useState<EditQuestion[]>([blankMcq()]);
  const [locked, setLocked] = useState(false);
  const [published, setPublished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!quizId) return;
    let cancelled = false;
    fetch(`/api/quizzes/${quizId}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.role !== "teacher") {
          setError(data.error ?? "You cannot edit this quiz.");
          return;
        }
        const q = data.quiz;
        setTitle(q.title);
        setInstructions(q.instructionsMd ?? "");
        setTimeLimit(q.timeLimitMinutes ? String(q.timeLimitMinutes) : "");
        setMaxAttempts(String(q.maxAttempts));
        setDueAt(toLocalInput(q.dueAt));
        setPublished(Boolean(q.publishedAt));
        setLocked(Boolean(data.hasAttempts));
        setQuestions(
          q.questions.map((x: Omit<EditQuestion, "key">) => ({ ...x, key: newKey() })),
        );
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  function update(i: number, patch: Partial<EditQuestion>) {
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  }
  function move(i: number, dir: -1 | 1) {
    setQuestions((qs) => {
      const j = i + dir;
      if (j < 0 || j >= qs.length) return qs;
      const next = [...qs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  async function save(publish: boolean) {
    setSaving(true);
    setError(null);
    try {
      const body = {
        title,
        instructionsMd: instructions || null,
        timeLimitMinutes: timeLimit ? Number(timeLimit) : null,
        maxAttempts: Number(maxAttempts) || 1,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        questions: questions.map(({ type, promptMd, options, correctIndex, points }) => ({
          type,
          promptMd,
          options,
          correctIndex,
          points: Number(points) || 1,
        })),
        publish,
      };
      const res = await fetch(quizId ? `/api/quizzes/${quizId}` : `/api/courses/${courseId}/quizzes`, {
        method: quizId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save the quiz");
        return;
      }
      const id = quizId ?? data.quiz.id;
      if (quizId && publish && !published) {
        const p = await fetch(`/api/quizzes/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ published: true }),
        });
        if (!p.ok) {
          setError((await p.json()).error ?? "Saved, but could not publish");
          return;
        }
      }
      router.push(`/courses/${courseId}/quizzes/${id}`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="text-sm text-muted">Loading quiz…</div>;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">{quizId ? "Edit quiz" : "New quiz"}</h2>
        <p className="text-sm text-muted">
          Multiple-choice and true/false questions are graded automatically. Mark the correct option with the circle.
        </p>
      </div>

      <section className="space-y-3 rounded-md border border-line bg-surface p-5">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-muted">Title</span>
          <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Unit 2 quiz: TCP and UDP" />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-muted">Instructions (optional)</span>
          <textarea className={field} rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted">Time limit (minutes, optional)</span>
            <input className={field} type="number" min={1} max={300} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted">Attempts allowed</span>
            <input className={field} type="number" min={1} max={10} value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted">Due (optional)</span>
            <input className={field} type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </label>
        </div>
      </section>

      {locked && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-ink">
          Students have already answered this quiz, so its questions can no longer change (their scores would become wrong).
          You can still change the title, instructions, time limit, attempts and due date.
        </div>
      )}

      <section className="space-y-3">
        {questions.map((q, i) => (
          <div key={q.key} className="space-y-3 rounded-md border border-line bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink">
                Question {i + 1} <span className="font-normal text-muted">· {q.type === "true_false" ? "True / false" : "Multiple choice"}</span>
              </span>
              {!locked && (
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => move(i, -1)} className="rounded p-1 text-muted hover:bg-tile" aria-label="Move up">
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} className="rounded p-1 text-muted hover:bg-tile" aria-label="Move down">
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}
                    className="rounded p-1 text-muted hover:bg-tile hover:text-red-500"
                    aria-label="Delete question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
            <textarea
              className={field}
              rows={2}
              disabled={locked}
              value={q.promptMd}
              onChange={(e) => update(i, { promptMd: e.target.value })}
              placeholder="Question text"
            />
            <div className="space-y-2">
              {q.options.map((opt, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`correct-${q.key}`}
                    checked={q.correctIndex === oi}
                    disabled={locked}
                    onChange={() => update(i, { correctIndex: oi })}
                    className="h-4 w-4 accent-[var(--color-brand)]"
                    aria-label={`Option ${oi + 1} is correct`}
                  />
                  <input
                    className={field}
                    value={opt}
                    disabled={locked || q.type === "true_false"}
                    onChange={(e) => update(i, { options: q.options.map((o, j) => (j === oi ? e.target.value : o)) })}
                    placeholder={`Option ${oi + 1}`}
                  />
                  {!locked && q.type === "mcq_single" && q.options.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        update(i, {
                          options: q.options.filter((_, j) => j !== oi),
                          correctIndex: q.correctIndex === oi ? 0 : q.correctIndex > oi ? q.correctIndex - 1 : q.correctIndex,
                        })
                      }
                      className="rounded p-1 text-muted hover:text-red-500"
                      aria-label="Remove option"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!locked && q.type === "mcq_single" && q.options.length < 6 ? (
                <button
                  type="button"
                  onClick={() => update(i, { options: [...q.options, ""] })}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  + Add option
                </button>
              ) : (
                <span />
              )}
              <label className="flex items-center gap-2 text-xs text-muted">
                Points
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={locked}
                  value={q.points}
                  onChange={(e) => update(i, { points: Number(e.target.value) })}
                  className="w-16 rounded-md border border-line bg-tile px-2 py-1 text-sm text-ink"
                />
              </label>
            </div>
          </div>
        ))}

        {!locked && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuestions((qs) => [...qs, blankMcq()])}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:border-brand"
            >
              <Plus className="h-4 w-4" /> Multiple-choice question
            </button>
            <button
              type="button"
              onClick={() => setQuestions((qs) => [...qs, blankTrueFalse()])}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:border-brand"
            >
              <Plus className="h-4 w-4" /> True / false question
            </button>
          </div>
        )}
      </section>

      {error && <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-500">{error}</div>}

      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-md border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-tile"
        >
          Cancel
        </button>
        {!published && (
          <button
            type="button"
            disabled={saving}
            onClick={() => save(false)}
            className="rounded-md border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-brand disabled:opacity-50"
          >
            Save as draft
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => save(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {published ? "Save changes" : "Save and publish"}
        </button>
      </div>
    </div>
  );
}
