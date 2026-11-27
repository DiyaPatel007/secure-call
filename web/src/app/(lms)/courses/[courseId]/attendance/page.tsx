import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceSessions } from "@/db/schema";

export default async function CourseAttendancePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const sessions = await db
    .select()
    .from(attendanceSessions)
    .where(eq(attendanceSessions.courseId, courseId))
    .orderBy(desc(attendanceSessions.startedAt));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-ink">Attendance Register</h2>

      {sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
          No attendance sessions recorded yet. Start a Live E2EE Class to track attendance automatically.
        </div>
      ) : (
        <div className="space-y-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 text-sm"
            >
              <div>
                <div className="font-medium text-ink">{s.title}</div>
                <div className="text-xs text-muted">
                  Mode: {s.mode} · Started {new Date(s.startedAt).toLocaleString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
