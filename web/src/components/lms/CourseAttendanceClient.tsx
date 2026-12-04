"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Radio, RefreshCw, Video } from "lucide-react";
import { forgetHostedMeeting, generateRoomSecret, rememberHostedMeeting } from "@/crypto/keys";
import { LiveClassLinks } from "./LiveClassLinks";

type AttendanceSessionItem = {
  id: string;
  title: string;
  mode: string;
  startedAt: string;
  endedAt: string | null;
};

type StudentRow = {
  id: string;
  fullName: string;
  studentRollNo: string | null;
};

type AttendanceRecordItem = {
  sessionId: string;
  studentId: string;
  status: string;
  joinedAt?: string | null;
  leftAt?: string | null;
  durationSeconds?: number;
};

/** Minutes a student has spent in a live class, including the stretch they are in right now. */
function minutesInClass(r: AttendanceRecordItem | undefined): number | null {
  if (!r?.joinedAt) return null;
  let seconds = r.durationSeconds ?? 0;
  const joined = new Date(r.joinedAt).getTime();
  const left = r.leftAt ? new Date(r.leftAt).getTime() : 0;
  if (!left || left < joined) seconds += Math.max(0, (Date.now() - joined) / 1000);
  return Math.round(seconds / 60);
}

type LiveSessionItem = {
  id: string;
  roomCode: string;
  title: string;
  status: string;
  createdAt: string;
};

export function CourseAttendanceClient({
  courseId,
  canManage,
  currentUserId,
  initialSessions,
  initialRecords,
  students,
  activeLive,
}: {
  courseId: string;
  canManage: boolean;
  currentUserId: string;
  initialSessions: AttendanceSessionItem[];
  initialRecords: AttendanceRecordItem[];
  students: StudentRow[];
  activeLive: LiveSessionItem | null;
}) {
  const router = useRouter();
  const [sessions, setSessions] = useState(initialSessions);
  const [records, setRecords] = useState(initialRecords);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    initialSessions[0]?.id ?? "",
  );
  const [live, setLive] = useState(activeLive);
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const recordMap = new Map<string, string>();
  const recordById = new Map<string, AttendanceRecordItem>();
  for (const r of records) {
    recordMap.set(`${r.sessionId}:${r.studentId}`, r.status);
    recordById.set(`${r.sessionId}:${r.studentId}`, r);
  }
  const selectedSession = sessions.find((s) => s.id === selectedSessionId);
  const selectedIsLive = selectedSession?.mode === "live_e2ee";

  // Live classes fill the register by themselves; this pulls in the latest joins.
  async function refreshRecords() {
    const res = await fetch(`/api/courses/${courseId}/attendance`);
    if (!res.ok) return;
    const data = await res.json();
    setRecords(data.records ?? []);
  }

  async function startLiveLecture() {
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/live`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ waitingRoom: true }),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        // The key is made here and stays in this browser; the server only gets the room code.
        rememberHostedMeeting(data.room, { secret: generateRoomSecret(), hostKey: data.hostKey });
        setLive(data.liveSession);
        if (data.attendanceSession) {
          const s = {
            ...data.attendanceSession,
            startedAt: data.attendanceSession.startedAt ?? new Date().toISOString(),
            endedAt: null,
          };
          setSessions((prev) => [s, ...prev]);
          setSelectedSessionId(s.id);
        }
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function endLiveLecture() {
    if (!live) return;
    setBusy(true);
    try {
      await fetch(`/api/courses/${courseId}/live`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: live.id }),
      });
      forgetHostedMeeting(live.roomCode);
      setLive(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function createManualSession(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_session",
          title: newTitle.trim(),
          mode: "in_person",
        }),
      });
      const data = await res.json();
      if (res.ok && data.session) {
        const s = {
          ...data.session,
          startedAt: data.session.startedAt ?? new Date().toISOString(),
        };
        setSessions((prev) => [s, ...prev]);
        setSelectedSessionId(s.id);
        setNewTitle("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function markStudent(
    sessionId: string,
    studentId: string,
    status: "present" | "late" | "absent" | "excused",
  ) {
    setRecords((prev) => {
      const filtered = prev.filter(
        (r) => !(r.sessionId === sessionId && r.studentId === studentId),
      );
      return [...filtered, { sessionId, studentId, status }];
    });
    await fetch(`/api/courses/${courseId}/attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "mark",
        sessionId,
        records: [{ studentId, status }],
      }),
    });
  }

  // Student view
  if (!canManage) {
    const presentCount = sessions.filter((s) => {
      const st = recordMap.get(`${s.id}:${currentUserId}`);
      return st === "present" || st === "late";
    }).length;
    const pct =
      sessions.length > 0 ? Math.round((presentCount / sessions.length) * 100) : null;

    return (
      <div className="space-y-6">
        {live && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand/40 bg-brand-soft p-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-red-500">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                <span>LIVE CLASS IN PROGRESS</span>
              </div>
              <div className="mt-1 text-base font-semibold text-ink">{live.title}</div>
              <p className="mt-0.5 text-xs text-muted">
                Open the join link your professor sent (class group or college email), or open the room and paste it there.
              </p>
            </div>
            <Link
              href={`/m/${live.roomCode}`}
              className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-on-brand hover:opacity-90"
            >
              Join Room {live.roomCode}
            </Link>
          </div>
        )}

        <div className="flex items-center justify-between rounded-2xl border border-line bg-surface p-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">My Attendance</h2>
            <p className="text-xs text-muted">Your attendance across recorded class sessions.</p>
          </div>
          <div className="rounded-xl bg-tile px-4 py-2 text-sm font-bold text-ink">
            {pct !== null ? `${pct}% (${presentCount}/${sessions.length})` : "No sessions yet"}
          </div>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
            No attendance sessions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {sessions.map((s) => {
              const status = recordMap.get(`${s.id}:${currentUserId}`) ?? "unrecorded";
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-5 py-3.5 text-sm"
                >
                  <div>
                    <div className="font-medium text-ink">{s.title}</div>
                    <div className="text-xs text-muted">
                      {new Date(s.startedAt).toLocaleString()} · {s.mode}
                    </div>
                  </div>
                  <span className="rounded bg-tile px-2.5 py-1 text-xs font-semibold uppercase text-ink">
                    {status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Professor view
  return (
    <div className="space-y-6">
      {/* Live E2EE Lecture Card */}
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Video className="h-4 w-4 text-brand" />
              <span>Live class</span>
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Starts an encrypted live class and opens an attendance register. Students who join while signed in
              are marked automatically (present, or late after 10 minutes), with their time in class.
            </p>
          </div>

          {live ? (
            <div className="flex max-w-xl flex-col items-end gap-2">
              <LiveClassLinks room={live.roomCode} />
              <button
                type="button"
                disabled={busy}
                onClick={endLiveLecture}
                className="rounded-xl border border-red-500/30 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10"
              >
                End Session
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={startLiveLecture}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
              <span>Start live class</span>
            </button>
          )}
        </div>
      </div>

      {/* Create manual attendance session */}
      <form
        onSubmit={createManualSession}
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <input
          required
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="New Attendance Session (e.g. Lecture 4 · Nov 28)"
          className="flex-1 rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-on-brand"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Session</span>
        </button>
      </form>

      {/* Attendance Register */}
      {sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
          No attendance sessions recorded yet.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshRecords}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSessionId(s.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                  selectedSessionId === s.id
                    ? "bg-brand text-on-brand"
                    : "border border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                {s.title}
              </button>
            ))}
          </div>

          {selectedSessionId && (
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Roll No</th>
                    <th className="px-4 py-3">Status</th>
                    {selectedIsLive && <th className="px-4 py-3">Time in class</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {students.length === 0 ? (
                    <tr>
                      <td colSpan={selectedIsLive ? 4 : 3} className="px-4 py-6 text-center text-xs text-muted">
                        No students enrolled in this course.
                      </td>
                    </tr>
                  ) : (
                    students.map((st) => {
                      const current = recordMap.get(`${selectedSessionId}:${st.id}`) ?? "";
                      return (
                        <tr key={st.id}>
                          <td className="px-4 py-3 font-medium text-ink">{st.fullName}</td>
                          <td className="px-4 py-3 font-mono text-xs text-muted">
                            {st.studentRollNo ?? "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {(["present", "late", "absent", "excused"] as const).map(
                                (opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      markStudent(selectedSessionId, st.id, opt)
                                    }
                                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                                      current === opt
                                        ? "bg-brand text-on-brand"
                                        : "border border-line bg-tile text-muted hover:text-ink"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ),
                              )}
                            </div>
                          </td>
                          {selectedIsLive && (
                            <td className="px-4 py-3 text-xs text-muted">
                              {(() => {
                                const r = recordById.get(`${selectedSessionId}:${st.id}`);
                                const mins = minutesInClass(r);
                                if (mins === null) return "did not join";
                                const joined = new Date(r!.joinedAt!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                                return `${mins} min · last joined ${joined}`;
                              })()}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
