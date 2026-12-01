import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { Calendar as CalendarIcon, Download } from "lucide-react";
import { db } from "@/db";
import { assignments, courseEnrollments, courses, instituteSettings } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";

export const instant = false;

export default async function CalendarPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/calendar");

  const [branding] = await db
    .select()
    .from(instituteSettings)
    .where(eq(instituteSettings.id, 1))
    .limit(1);

  const isAdmin = isAdminRole(user.role);
  let upcoming: Array<{
    id: string;
    title: string;
    dueAt: Date | null;
    courseId: string;
    courseCode: string;
    courseTitle: string;
  }> = [];

  if (isAdmin) {
    upcoming = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        dueAt: assignments.dueAt,
        courseId: courses.id,
        courseCode: courses.code,
        courseTitle: courses.title,
      })
      .from(assignments)
      .innerJoin(courses, eq(assignments.courseId, courses.id))
      .where(isNotNull(assignments.dueAt))
      .orderBy(asc(assignments.dueAt))
      .limit(50);
  } else {
    const enrolled = await db
      .select({ courseId: courseEnrollments.courseId })
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.userId, user.id),
          eq(courseEnrollments.status, "active"),
        ),
      );
    const courseIds = enrolled.map((e) => e.courseId);
    if (courseIds.length > 0) {
      upcoming = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueAt: assignments.dueAt,
          courseId: courses.id,
          courseCode: courses.code,
          courseTitle: courses.title,
        })
        .from(assignments)
        .innerJoin(courses, eq(assignments.courseId, courses.id))
        .where(and(inArray(assignments.courseId, courseIds), isNotNull(assignments.dueAt)))
        .orderBy(asc(assignments.dueAt))
        .limit(50);
    }
  }

  return (
    <AppShell
      user={user}
      platformTitle={branding?.platformTitle ?? "DAU LMS"}
      shortName={branding?.shortName ?? "DAU"}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="erp-title text-2xl font-bold text-ink">Calendar</h1>
            <p className="mt-1 text-sm text-muted">
              Upcoming assignment deadlines across your courses.
            </p>
          </div>
          <a
            href="/api/calendar/ics"
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:border-brand"
          >
            <Download className="h-4 w-4 text-brand" />
            <span>Export .ics Feed</span>
          </a>
        </div>

        {upcoming.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
            <CalendarIcon className="mx-auto mb-3 h-8 w-8 text-muted" />
            <p className="text-sm text-muted">No upcoming deadlines scheduled.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {upcoming.map((item) => (
              <Link
                key={item.id}
                href={`/courses/${item.courseId}/classwork`}
                className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 hover:border-brand"
              >
                <div>
                  <div className="text-xs font-semibold text-brand">
                    {item.courseCode} · {item.courseTitle}
                  </div>
                  <div className="text-sm font-medium text-ink">{item.title}</div>
                </div>
                <div className="text-xs text-muted">
                  Due {item.dueAt ? new Date(item.dueAt).toLocaleString() : "—"}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
