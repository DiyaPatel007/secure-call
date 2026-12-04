"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Award, CheckCircle2, Loader2, X } from "lucide-react";

type GradeAssignment = {
  id: string;
  title: string;
  maxPoints: number;
  dueAt: string | null;
  /** Quizzes are graded automatically (best attempt) and cannot be edited here. */
  kind?: "assignment" | "quiz";
};

type GradeStudent = {
  id: string;
  fullName: string;
  studentRollNo: string | null;
};

type GradeCell = {
  submissionId: string | null;
  status: string;
  score: number | null;
  feedbackMd: string | null;
};

export function CourseGradesClient({
  canManage,
  assignments,
  students,
  initialCells,
}: {
  canManage: boolean;
  assignments: GradeAssignment[];
  students: GradeStudent[];
  initialCells: Record<string, GradeCell>;
}) {
  const router = useRouter();
  const [cells, setCells] = useState<Record<string, GradeCell>>(initialCells);
  const [editing, setEditing] = useState<{
    student: GradeStudent;
    assignment: GradeAssignment;
  } | null>(null);
  const [scoreInput, setScoreInput] = useState("");
  const [feedbackInput, setFeedbackInput] = useState("");
  const [saving, setSaving] = useState(false);

  function openCell(student: GradeStudent, assignment: GradeAssignment) {
    if (!canManage || assignment.kind === "quiz") return;
    const cell = cells[`${student.id}:${assignment.id}`];
    setEditing({ student, assignment });
    setScoreInput(cell?.score != null ? String(cell.score) : "");
    setFeedbackInput(cell?.feedbackMd ?? "");
  }

  async function saveCell(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const numeric = Number(scoreInput);
    if (scoreInput === "" || Number.isNaN(numeric) || numeric < 0) return;

    setSaving(true);
    try {
      const key = `${editing.student.id}:${editing.assignment.id}`;
      const existingCell = cells[key];
      const res = await fetch(`/api/assignments/${editing.assignment.id}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: existingCell?.submissionId ?? null,
          studentId: editing.student.id,
          score: Math.round(numeric),
          feedbackMd: feedbackInput || null,
          returnToStudent: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.submission) {
        setCells((prev) => ({
          ...prev,
          [key]: {
            submissionId: data.submission.id,
            status: data.submission.status,
            score: data.submission.score,
            feedbackMd: data.submission.feedbackMd,
          },
        }));
        setEditing(null);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  // Student personal grades view
  if (!canManage) {
    const me = students[0];
    let earnedTotal = 0;
    let maxTotal = 0;
    for (const a of assignments) {
      const c = me ? cells[`${me.id}:${a.id}`] : undefined;
      if (c?.score != null) {
        earnedTotal += c.score;
        maxTotal += a.maxPoints;
      }
    }
    const overallPct = maxTotal > 0 ? Math.round((earnedTotal / maxTotal) * 100) : null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">My Grades</h2>
            <p className="text-xs text-muted">
              Your returned assignment scores and instructor feedback.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-2 text-brand-ink">
            <Award className="h-5 w-5 text-brand" />
            <div className="text-sm font-bold">
              {overallPct !== null ? `${overallPct}% (${earnedTotal}/${maxTotal})` : "No grades yet"}
            </div>
          </div>
        </div>

        {assignments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
            No assignments posted in this course yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Assignment</th>
                  <th className="px-4 py-3">Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {assignments.map((a) => {
                  const cell = me ? cells[`${me.id}:${a.id}`] : undefined;
                  return (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-medium text-ink">{a.title}</td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {a.dueAt ? new Date(a.dueAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-tile px-2 py-0.5 text-xs font-medium capitalize text-muted">
                          {(cell?.status ?? "assigned").replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-ink">
                        {cell?.score != null ? (
                          <span className="inline-flex items-center gap-1 text-green-500">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {cell.score} / {a.maxPoints}
                          </span>
                        ) : (
                          <span className="text-xs font-normal text-muted">
                            — / {a.maxPoints}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {cell?.feedbackMd ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // Professor Gradebook Matrix
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Gradebook Matrix</h2>
          <p className="text-xs text-muted">
            Click any cell to enter or update a student&apos;s grade and return feedback.
          </p>
        </div>
      </div>

      {students.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
          No students enrolled in this course yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Roll No</th>
                <th className="px-4 py-3">Overall</th>
                {assignments.map((a) => (
                  <th key={a.id} className="px-4 py-3">
                    <div>{a.title}</div>
                    <div className="text-[10px] font-normal">/{a.maxPoints} pts</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {students.map((st) => {
                let earned = 0;
                let max = 0;
                for (const a of assignments) {
                  const c = cells[`${st.id}:${a.id}`];
                  if (c?.score != null) {
                    earned += c.score;
                    max += a.maxPoints;
                  }
                }
                const pct = max > 0 ? `${Math.round((earned / max) * 100)}%` : "—";

                return (
                  <tr key={st.id} className="hover:bg-tile/30">
                    <td className="px-4 py-3 font-medium text-ink">{st.fullName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted">
                      {st.studentRollNo ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-brand">{pct}</td>
                    {assignments.map((a) => {
                      const cell = cells[`${st.id}:${a.id}`];
                      return (
                        <td key={a.id} className="px-4 py-2 text-xs">
                          <button
                            type="button"
                            onClick={() => openCell(st, a)}
                            className="rounded-lg border border-transparent px-2 py-1 text-left transition-colors hover:border-brand hover:bg-tile"
                          >
                            {cell?.score != null ? (
                              <span className="font-semibold text-ink">
                                {cell.score} / {a.maxPoints}
                              </span>
                            ) : (
                              <span className="text-muted">
                                {cell?.status ? cell.status.replace("_", " ") : "—"}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">{editing.student.fullName}</h3>
                <p className="text-xs text-muted">
                  {editing.assignment.title} (Max {editing.assignment.maxPoints} pts)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded p-1 text-muted hover:bg-tile"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={saveCell} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Score</label>
                <input
                  required
                  type="number"
                  min={0}
                  max={editing.assignment.maxPoints}
                  value={scoreInput}
                  onChange={(e) => setScoreInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Feedback (optional)
                </label>
                <textarea
                  rows={3}
                  value={feedbackInput}
                  onChange={(e) => setFeedbackInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Return Grade</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
