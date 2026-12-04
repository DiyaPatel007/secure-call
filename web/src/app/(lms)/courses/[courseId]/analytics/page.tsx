import { redirect } from "next/navigation";
import { AlertTriangle, CalendarCheck, CheckCircle2, ClipboardCheck, Download, Upload, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { RISK_RULES, courseAnalytics, type StudentStat } from "@/lib/analytics";

export const instant = false;

const show = (v: number | null, suffix = "%") => (v === null ? "—" : `${v}${suffix}`);

function Bar({ value, tone = "brand" }: { value: number | null; tone?: "brand" | "warn" }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-tile">
      <div
        className={`h-full rounded-full ${tone === "warn" ? "bg-amber-500" : "bg-brand"}`}
        style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }}
      />
    </div>
  );
}

function Stat({ icon, label, value, note }: { icon: React.ReactNode; label: string; value: string; note?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold text-ink">{value}</div>
      {note && <div className="text-[11px] text-muted">{note}</div>}
    </div>
  );
}

function studentsCsv(rows: StudentStat[]) {
  const head = ["Student", "Roll no", "Handed in", "On time", "Missing", "Avg grade %", "Quiz avg %", "Attendance %", "Needs attention"];
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((s) =>
    [s.fullName, s.studentRollNo, s.handedIn, s.onTime, s.missing, s.avgGradePct, s.quizAvgPct, s.attendancePct, s.flags.join("; ")]
      .map(cell)
      .join(","),
  );
  return `data:text/csv;charset=utf-8,${encodeURIComponent([head.map(cell).join(","), ...lines].join("\n"))}`;
}

export default async function CourseAnalyticsPage({ params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");
  if (!access.canManage) redirect(`/courses/${courseId}/progress`);

  const a = await courseAnalytics(courseId);
  const flagged = a.students.filter((s) => s.flags.length > 0);
  const th = "px-4 py-2 font-semibold";
  const td = "px-4 py-2";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Course analytics</h2>
          <p className="text-sm text-muted">
            How the class is doing on assignments, quizzes and attendance, worked out from what is recorded so far.
          </p>
        </div>
        {a.studentCount > 0 && (
          <a
            href={studentsCsv(a.students)}
            download={`${access.course.code}-analytics.csv`}
            className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm font-medium text-ink hover:border-brand hover:text-brand"
          >
            <Download className="h-4 w-4" /> Download CSV
          </a>
        )}
      </div>

      {a.studentCount === 0 ? (
        <p className="rounded-md border border-dashed border-line p-6 text-sm text-muted">No students are enrolled yet.</p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Stat icon={<Users className="h-3.5 w-3.5" />} label="Students" value={String(a.studentCount)} />
            <Stat
              icon={<Upload className="h-3.5 w-3.5" />}
              label="Work handed in"
              value={show(a.summary.handedInPct)}
              note="of assignments past their due date"
            />
            <Stat
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
              label="On time"
              value={show(a.summary.onTimePct)}
              note="of work handed in"
            />
            <Stat icon={<ClipboardCheck className="h-3.5 w-3.5" />} label="Average grade" value={show(a.summary.avgGradePct)} note="graded assignments" />
            <Stat icon={<ClipboardCheck className="h-3.5 w-3.5" />} label="Quiz average" value={show(a.summary.quizAvgPct)} note="best attempt" />
            <Stat icon={<CalendarCheck className="h-3.5 w-3.5" />} label="Attendance" value={show(a.summary.attendancePct)} note="present or late" />
          </section>

          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Students who may need help ({flagged.length})
            </h3>
            <p className="text-xs text-muted">
              Flagged when {RISK_RULES.missingAssignments} or more assignments are missing, attendance is below{" "}
              {RISK_RULES.attendancePct}%, or the average grade or quiz score is below {RISK_RULES.scorePct}%.
            </p>
            {flagged.length === 0 ? (
              <p className="rounded-md border border-line bg-surface p-4 text-sm text-muted">Nobody is flagged right now.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {flagged.map((s) => (
                  <div key={s.id} className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                    <div className="font-semibold text-ink">{s.fullName}</div>
                    <div className="text-xs text-muted">{s.flags.join(" · ")}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Students</h3>
            <div className="overflow-x-auto rounded-md border border-line bg-surface">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th className={th}>Student</th>
                    <th className={th}>Handed in</th>
                    <th className={th}>Missing</th>
                    <th className={th}>Avg grade</th>
                    <th className={th}>Quiz avg</th>
                    <th className={th}>Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {a.students.map((s) => (
                    <tr key={s.id} className={`border-b border-line/60 ${s.flags.length ? "bg-amber-500/5" : ""}`}>
                      <td className={`${td} text-ink`}>
                        {s.fullName}
                        {s.studentRollNo && <span className="ml-2 font-mono text-xs text-muted">{s.studentRollNo}</span>}
                      </td>
                      <td className={`${td} text-ink`}>
                        {s.handedIn} <span className="text-xs text-muted">({s.onTime} on time)</span>
                      </td>
                      <td className={`${td} ${s.missing >= RISK_RULES.missingAssignments ? "font-semibold text-amber-600" : "text-ink"}`}>{s.missing}</td>
                      <td className={`${td} text-ink`}>{show(s.avgGradePct)}</td>
                      <td className={`${td} text-ink`}>{show(s.quizAvgPct)}</td>
                      <td className={`${td} w-40`}>
                        <div className="text-ink">{show(s.attendancePct)}</div>
                        <Bar value={s.attendancePct} tone={s.attendancePct !== null && s.attendancePct < RISK_RULES.attendancePct ? "warn" : "brand"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">Assignments</h3>
              {a.assignments.length === 0 ? (
                <p className="text-sm text-muted">No assignments yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-line bg-surface">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-muted">
                        <th className={th}>Assignment</th>
                        <th className={th}>Handed in</th>
                        <th className={th}>Late</th>
                        <th className={th}>Missing</th>
                        <th className={th}>Avg score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {a.assignments.map((x) => (
                        <tr key={x.id} className="border-b border-line/60">
                          <td className={`${td} text-ink`}>
                            {x.title}
                            <div className="text-[11px] text-muted">
                              {x.dueAt ? `due ${x.dueAt.toLocaleDateString("en-IN")}` : "no due date"}
                              {!x.pastDue && x.dueAt ? " · still open" : ""}
                            </div>
                          </td>
                          <td className={`${td} w-32`}>
                            <div className="text-ink">
                              {x.handedIn}/{a.studentCount}
                            </div>
                            <Bar value={(100 * x.handedIn) / a.studentCount} />
                          </td>
                          <td className={`${td} text-ink`}>{x.late}</td>
                          <td className={`${td} text-ink`}>{x.pastDue ? x.missing : "—"}</td>
                          <td className={`${td} text-ink`}>
                            {show(x.avgScorePct)} <span className="text-[11px] text-muted">({x.graded} graded)</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">Quizzes</h3>
              {a.quizzes.length === 0 ? (
                <p className="text-sm text-muted">No published quizzes yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-line bg-surface">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-muted">
                        <th className={th}>Quiz</th>
                        <th className={th}>Taken by</th>
                        <th className={th}>Average</th>
                        <th className={th}>Hardest question</th>
                      </tr>
                    </thead>
                    <tbody>
                      {a.quizzes.map((q) => (
                        <tr key={q.id} className="border-b border-line/60">
                          <td className={`${td} text-ink`}>{q.title}</td>
                          <td className={`${td} text-ink`}>
                            {q.attempted}/{a.studentCount}
                          </td>
                          <td className={`${td} w-32`}>
                            <div className="text-ink">{show(q.avgBestPct)}</div>
                            <Bar value={q.avgBestPct} />
                          </td>
                          <td className={`${td} text-xs text-muted`}>
                            {q.hardestQuestion ? (
                              <>
                                <span className="text-ink">{q.hardestQuestion.prompt}</span> · {q.hardestQuestion.correctPct}% correct
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Classes</h3>
            {a.sessions.length === 0 ? (
              <p className="text-sm text-muted">No attendance sessions yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-line bg-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs text-muted">
                      <th className={th}>Class</th>
                      <th className={th}>Present</th>
                      <th className={th}>Late</th>
                      <th className={th}>Absent / excused</th>
                      <th className={th}>Not marked</th>
                      <th className={th}>Avg time in live class</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.sessions.map((s) => (
                      <tr key={s.id} className="border-b border-line/60">
                        <td className={`${td} text-ink`}>
                          {s.title}
                          <div className="text-[11px] text-muted">
                            {s.startedAt.toLocaleDateString("en-IN")} · {s.live ? "live class (automatic)" : "in person"}
                          </div>
                        </td>
                        <td className={`${td} text-ink`}>{s.present}</td>
                        <td className={`${td} text-ink`}>{s.late}</td>
                        <td className={`${td} text-ink`}>{s.absent}</td>
                        <td className={`${td} text-ink`}>{s.notMarked}</td>
                        <td className={`${td} text-ink`}>{s.live ? show(s.avgMinutes, " min") : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
