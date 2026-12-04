import { redirect } from "next/navigation";
import { Award, CalendarCheck, ClipboardCheck, Flame, Lock, Trophy, Upload } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import {
  BADGES,
  POINTS_PER_LEVEL,
  courseProgress,
  shortName,
  type BadgeId,
  type StudentProgress,
} from "@/lib/gamification";

export const instant = false;

function withRanks(list: StudentProgress[]) {
  const sorted = [...list].sort((a, b) => b.points - a.points || a.fullName.localeCompare(b.fullName));
  let rank = 0;
  let last = -1;
  return sorted.map((s, i) => {
    if (s.points !== last) {
      rank = i + 1;
      last = s.points;
    }
    return { ...s, rank };
  });
}

function LevelBar({ s }: { s: StudentProgress }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted">
        <span>Level {s.level}</span>
        <span>
          {POINTS_PER_LEVEL - (s.points % POINTS_PER_LEVEL)} points to level {s.level + 1}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-tile">
        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round(s.levelProgress * 100)}%` }} />
      </div>
    </div>
  );
}

export default async function CourseProgressPage({ params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  const ranked = withRanks(await courseProgress(courseId));

  if (access.canManage) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Class progress</h2>
          <p className="text-sm text-muted">
            Points come from work handed in on time, quizzes and attendance. Students see their own progress and a
            leaderboard with first names only.
          </p>
        </div>
        {ranked.length === 0 ? (
          <p className="text-sm text-muted">No students are enrolled yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-4 py-2 font-semibold">#</th>
                  <th className="px-4 py-2 font-semibold">Student</th>
                  <th className="px-4 py-2 font-semibold">Points</th>
                  <th className="px-4 py-2 font-semibold">Level</th>
                  <th className="px-4 py-2 font-semibold">On time / late</th>
                  <th className="px-4 py-2 font-semibold">Quizzes</th>
                  <th className="px-4 py-2 font-semibold">Attended</th>
                  <th className="px-4 py-2 font-semibold">Streak</th>
                  <th className="px-4 py-2 font-semibold">Badges</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((s) => (
                  <tr key={s.studentId} className="border-b border-line/60">
                    <td className="px-4 py-2 text-muted">{s.rank}</td>
                    <td className="px-4 py-2 text-ink">
                      {s.fullName}
                      {s.studentRollNo && <span className="ml-2 font-mono text-xs text-muted">{s.studentRollNo}</span>}
                    </td>
                    <td className="px-4 py-2 font-semibold text-ink">{s.points}</td>
                    <td className="px-4 py-2 text-ink">{s.level}</td>
                    <td className="px-4 py-2 text-ink">
                      {s.counts.onTime} / {s.counts.late}
                    </td>
                    <td className="px-4 py-2 text-ink">{s.counts.quizzes}</td>
                    <td className="px-4 py-2 text-ink">{s.counts.attended}</td>
                    <td className="px-4 py-2 text-ink">{s.streak}</td>
                    <td className="px-4 py-2 text-xs text-muted">
                      {s.badges.map((b) => BADGES[b].title).join(", ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted">
          Assignment on time +10 (late +4, up to +5 more for the grade) · quiz +5 plus up to +10 for the score · class
          attended +5 (late +2) · a new level every {POINTS_PER_LEVEL} points.
        </p>
      </div>
    );
  }

  const me = ranked.find((s) => s.studentId === user.id);
  if (!me) {
    return <p className="text-sm text-muted">Progress is shown for students enrolled in this course.</p>;
  }
  const top = ranked.slice(0, 10);
  const allBadges = Object.keys(BADGES) as BadgeId[];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">My progress</h2>
        <p className="text-sm text-muted">Earn points by handing in work on time, taking quizzes and attending classes.</p>
      </div>

      <section className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4 rounded-md border border-line bg-surface p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Points</div>
              <div className="text-4xl font-bold text-ink">{me.points}</div>
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Class rank</div>
              <div className="text-2xl font-bold text-ink">
                {me.rank} <span className="text-sm font-normal text-muted">of {ranked.length}</span>
              </div>
            </div>
          </div>
          <LevelBar s={me} />
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-md bg-tile p-3">
              <Upload className="mx-auto h-4 w-4 text-muted" />
              <div className="mt-1 text-lg font-semibold text-ink">{me.breakdown.assignments}</div>
              <div className="text-[11px] text-muted">from assignments</div>
            </div>
            <div className="rounded-md bg-tile p-3">
              <ClipboardCheck className="mx-auto h-4 w-4 text-muted" />
              <div className="mt-1 text-lg font-semibold text-ink">{me.breakdown.quizzes}</div>
              <div className="text-[11px] text-muted">from quizzes</div>
            </div>
            <div className="rounded-md bg-tile p-3">
              <CalendarCheck className="mx-auto h-4 w-4 text-muted" />
              <div className="mt-1 text-lg font-semibold text-ink">{me.breakdown.attendance}</div>
              <div className="text-[11px] text-muted">from attendance</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm text-ink">
            <Flame className={`h-5 w-5 ${me.streak > 0 ? "text-brand" : "text-muted"}`} />
            {me.streak > 0
              ? `${me.streak} assignment${me.streak > 1 ? "s" : ""} in a row on time. Keep it going!`
              : "Hand in your next assignment on time to start a streak."}
          </div>
        </div>

        <div className="space-y-3 rounded-md border border-line bg-surface p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Trophy className="h-4 w-4 text-brand" /> Leaderboard
          </h3>
          <ol className="space-y-1">
            {top.map((s) => (
              <li
                key={s.studentId}
                className={`flex items-center justify-between rounded px-2 py-1.5 text-sm ${
                  s.studentId === me.studentId ? "bg-brand-soft font-semibold text-ink" : "text-ink"
                }`}
              >
                <span>
                  <span className="mr-2 inline-block w-5 text-right text-muted">{s.rank}</span>
                  {s.studentId === me.studentId ? "You" : shortName(s.fullName)}
                </span>
                <span>{s.points}</span>
              </li>
            ))}
            {!top.some((s) => s.studentId === me.studentId) && (
              <li className="flex items-center justify-between rounded bg-brand-soft px-2 py-1.5 text-sm font-semibold text-ink">
                <span>
                  <span className="mr-2 inline-block w-5 text-right text-muted">{me.rank}</span>You
                </span>
                <span>{me.points}</span>
              </li>
            )}
          </ol>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Award className="h-4 w-4 text-brand" /> Badges
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {allBadges.map((b) => {
            const earned = me.badges.includes(b);
            return (
              <div
                key={b}
                className={`flex items-start gap-3 rounded-md border p-3 ${
                  earned ? "border-brand/50 bg-surface" : "border-line bg-tile/40 opacity-70"
                }`}
              >
                <div className={`rounded-md p-2 ${earned ? "bg-brand text-on-brand" : "bg-tile text-muted"}`}>
                  {earned ? <Award className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                </div>
                <div>
                  <div className="text-sm font-semibold text-ink">{BADGES[b].title}</div>
                  <div className="text-xs text-muted">{BADGES[b].description}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
