"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, Trash2, UserPlus, X } from "lucide-react";

type RosterPerson = {
  userId: string;
  fullName: string;
  email: string;
  studentRollNo: string | null;
  employeeId: string | null;
  courseRole: string;
};

type CandidateUser = {
  id: string;
  fullName: string;
  email: string;
  studentRollNo: string | null;
  role: string;
};

export function CoursePeopleClient({
  courseId,
  canManage,
  canAssignProfessors,
  initialRoster,
}: {
  courseId: string;
  canManage: boolean;
  canAssignProfessors: boolean;
  initialRoster: RosterPerson[];
}) {
  const router = useRouter();
  const [roster, setRoster] = useState<RosterPerson[]>(initialRoster);
  const [inviteModal, setInviteModal] = useState<"teacher" | "student" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [candidates, setCandidates] = useState<CandidateUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedRole, setSelectedRole] = useState<"instructor" | "co_instructor" | "ta">(
    "instructor",
  );
  const [bulkInput, setBulkInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const teachers = roster.filter(
    (r) =>
      r.courseRole === "instructor" ||
      r.courseRole === "co_instructor" ||
      r.courseRole === "ta",
  );
  const students = roster.filter(
    (r) => r.courseRole === "student" || r.courseRole === "auditor",
  );

  async function refreshRoster() {
    const res = await fetch(`/api/courses/${courseId}/enrollments`);
    const data = await res.json();
    if (res.ok && data.roster) {
      setRoster(data.roster);
    }
    router.refresh();
  }

  async function loadCandidates(q: string, kind: "teacher" | "student") {
    setSearching(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (kind === "teacher") params.set("role", "faculty");
      else params.set("role", "student");
      const res = await fetch(`/api/courses/${courseId}/candidates?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.users) {
        setCandidates(data.users);
      }
    } finally {
      setSearching(false);
    }
  }

  function openInvite(kind: "teacher" | "student") {
    setInviteModal(kind);
    setSearchQuery("");
    setBulkInput("");
    setErr(null);
    void loadCandidates("", kind);
  }

  async function addPerson(userId: string, courseRole: string) {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, courseRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "Failed to enroll user");
        return;
      }
      setMsg("Updated course roster.");
      await refreshRoster();
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkAdd(e: React.FormEvent) {
    e.preventDefault();
    const identifiers = bulkInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (identifiers.length === 0) return;

    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiers,
          courseRole: inviteModal === "teacher" ? selectedRole : "student",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "Failed to enroll");
        return;
      }
      setBulkInput("");
      setInviteModal(null);
      setMsg(
        `Enrolled ${data.enrolled} user(s)${
          data.notFound?.length ? ` · Not found: ${data.notFound.join(", ")}` : ""
        }`,
      );
      await refreshRoster();
    } finally {
      setBusy(false);
    }
  }

  async function removePerson(userId: string) {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/enrollments?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        await refreshRoster();
      }
    } finally {
      setBusy(false);
    }
  }

  const enrolledIds = new Set(roster.map((r) => r.userId));
  const filteredCandidates = candidates.filter((c) => !enrolledIds.has(c.id));

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {msg && (
        <div className="flex items-center justify-between rounded-xl border border-brand/30 bg-brand-soft px-4 py-2 text-xs text-brand-ink">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Teachers / Professors Section */}
      <section className="rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center justify-between border-b border-brand/40 pb-3">
          <h2 className="text-xl font-semibold text-brand">
            Professors &amp; Teachers ({teachers.length})
          </h2>
          {canAssignProfessors && (
            <button
              type="button"
              onClick={() => openInvite("teacher")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink hover:opacity-90"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Professor / TA</span>
            </button>
          )}
        </div>

        {teachers.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">No professors assigned yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {teachers.map((t) => (
              <li key={t.userId} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                    {t.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-ink">{t.fullName}</div>
                    <div className="text-xs text-muted">{t.email}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium capitalize text-brand-ink">
                    {t.courseRole.replace("_", " ")}
                  </span>
                  {canAssignProfessors && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removePerson(t.userId)}
                      className="rounded p-1.5 text-muted hover:bg-tile hover:text-red-500"
                      title="Remove from course"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Students Section */}
      <section className="rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center justify-between border-b border-brand/40 pb-3">
          <h2 className="text-xl font-semibold text-brand">
            {canManage ? "Students" : "Classmates"} ({students.length})
          </h2>
          {canManage && (
            <button
              type="button"
              onClick={() => openInvite("student")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Students</span>
            </button>
          )}
        </div>

        {students.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">No students enrolled yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {students.map((s) => (
              <li key={s.userId} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-tile text-sm font-bold text-ink">
                    {s.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-ink">{s.fullName}</div>
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <span>{s.email}</span>
                      {s.studentRollNo && (
                        <span className="font-mono">· {s.studentRollNo}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={`mailto:${s.email}`}
                    className="rounded p-1.5 text-muted hover:bg-tile hover:text-ink"
                    title="Email"
                  >
                    <Mail className="h-4 w-4" />
                  </a>
                  {canManage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removePerson(s.userId)}
                      className="rounded p-1.5 text-muted hover:bg-tile hover:text-red-500"
                      title="Remove student"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Invite / Enroll Modal */}
      {inviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">
                {inviteModal === "teacher" ? "Add Professor / TA" : "Enroll Students"}
              </h2>
              <button
                type="button"
                onClick={() => setInviteModal(null)}
                className="rounded-lg p-1 text-muted hover:bg-tile"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {err && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {err}
              </div>
            )}

            {inviteModal === "teacher" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Course Role</label>
                <select
                  value={selectedRole}
                  onChange={(e) =>
                    setSelectedRole(e.target.value as "instructor" | "co_instructor" | "ta")
                  }
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                >
                  <option value="instructor">Instructor (Professor)</option>
                  <option value="co_instructor">Co-Instructor</option>
                  <option value="ta">Teaching Assistant (TA)</option>
                </select>
              </div>
            )}

            <div className="space-y-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  void loadCandidates(e.target.value, inviteModal);
                }}
                placeholder="Search directory by name, email, or roll no..."
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
              />
              <div className="max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {searching ? (
                  <div className="flex justify-center py-6">
                    <Loader2 className="h-5 w-5 animate-spin text-brand" />
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted">
                    No matching users found.
                  </div>
                ) : (
                  filteredCandidates.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-medium text-ink">{c.fullName}</div>
                        <div className="text-muted">
                          {c.email}
                          {c.studentRollNo ? ` · ${c.studentRollNo}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          addPerson(
                            c.id,
                            inviteModal === "teacher" ? selectedRole : "student",
                          )
                        }
                        className="rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-on-brand hover:opacity-90"
                      >
                        Add
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <form onSubmit={handleBulkAdd} className="space-y-2 border-t border-line pt-3">
              <label className="block text-xs font-medium text-muted">
                Or paste email(s) / roll number(s) (comma or newline separated)
              </label>
              <textarea
                rows={2}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder="student1@dau.ac.in, 202401001"
                className="w-full rounded-lg border border-line bg-tile p-2 font-mono text-xs text-ink"
              />
              <button
                type="submit"
                disabled={busy || !bulkInput.trim()}
                className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
              >
                Enroll Entered Users
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
