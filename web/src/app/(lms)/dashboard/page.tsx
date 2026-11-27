import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { BookOpen, Video } from "lucide-react";
import { db } from "@/db";
import { courseEnrollments, courses, instituteSettings } from "@/db/schema";
import { getCurrentUser, isAdminRole, isFacultyOrAdmin } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";

export const instant = false;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/dashboard");
  }

  const [branding] = await db
    .select()
    .from(instituteSettings)
    .where(eq(instituteSettings.id, 1))
    .limit(1);

  const userCourses = isAdminRole(user.role)
    ? await db.select().from(courses).orderBy(desc(courses.createdAt)).limit(50)
    : await db
        .select({
          id: courses.id,
          code: courses.code,
          title: courses.title,
          section: courses.section,
          bannerColor: courses.bannerColor,
          joinCode: courses.joinCode,
          courseRole: courseEnrollments.courseRole,
        })
        .from(courseEnrollments)
        .innerJoin(courses, eq(courseEnrollments.courseId, courses.id))
        .where(eq(courseEnrollments.userId, user.id))
        .orderBy(desc(courses.createdAt));

  return (
    <AppShell
      user={user}
      platformTitle={branding?.platformTitle ?? "DAU LMS"}
      shortName={branding?.shortName ?? "DAU"}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-ink">
              Welcome back, {user.fullName.split(" ")[0]}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {isFacultyOrAdmin(user.role)
                ? "Manage your courses, live E2EE lectures, and grading."
                : "Your enrolled courses, upcoming deadlines, and live classes."}
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:border-brand"
          >
            <Video className="h-4 w-4 text-brand" />
            <span>Start Ad-Hoc E2EE Call</span>
          </Link>
        </div>

        {userCourses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
            <BookOpen className="mx-auto mb-3 h-8 w-8 text-muted" />
            <h2 className="text-base font-semibold text-ink">No courses yet</h2>
            <p className="mt-1 text-sm text-muted">
              {isFacultyOrAdmin(user.role)
                ? "Create your first course via POST /api/courses or the Admin Console."
                : "Ask your instructor for a course join code."}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {userCourses.map((c) => (
              <Link
                key={c.id}
                href={`/courses/${c.id}`}
                className="group overflow-hidden rounded-2xl border border-line bg-surface transition-all hover:border-brand hover:shadow-md"
              >
                <div
                  className="h-20 p-4 text-white"
                  style={{ backgroundColor: c.bannerColor || "#d97724" }}
                >
                  <div className="text-xs font-semibold uppercase tracking-wider opacity-90">
                    {c.code} {c.section ? `· ${c.section}` : ""}
                  </div>
                  <div className="mt-1 truncate text-lg font-bold">{c.title}</div>
                </div>
                <div className="flex items-center justify-between px-4 py-3 text-xs text-muted">
                  <span>Open Stream &amp; Classwork</span>
                  <span className="font-medium text-brand group-hover:underline">Enter →</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
