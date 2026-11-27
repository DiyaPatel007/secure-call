import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  courseEnrollments,
  courseLiveSessions,
  instituteSettings,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess, isTeachingCourseRole } from "@/lib/auth/course-access";
import { AppShell } from "@/components/layout/AppShell";
import { CourseNavTabs } from "@/components/lms/CourseNavTabs";

export const instant = false;

export default async function CourseLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) notFound();
  if (!access.canAccess) redirect("/dashboard");

  const { course, canManage } = access;

  const [branding, rosterTeachers, liveSessions] = await Promise.all([
    db
      .select()
      .from(instituteSettings)
      .where(eq(instituteSettings.id, 1))
      .limit(1)
      .then((r) => r[0]),
    db
      .select({
        fullName: users.fullName,
        courseRole: courseEnrollments.courseRole,
      })
      .from(courseEnrollments)
      .innerJoin(users, eq(courseEnrollments.userId, users.id))
      .where(
        and(
          eq(courseEnrollments.courseId, courseId),
          eq(courseEnrollments.status, "active"),
        ),
      ),
    db
      .select({ id: courseLiveSessions.id })
      .from(courseLiveSessions)
      .where(
        and(
          eq(courseLiveSessions.courseId, courseId),
          eq(courseLiveSessions.status, "live"),
        ),
      )
      .limit(1),
  ]);

  const professors = rosterTeachers
    .filter((r) => isTeachingCourseRole(r.courseRole))
    .map((r) => r.fullName);

  const isLive = liveSessions.length > 0;

  return (
    <AppShell
      user={user}
      platformTitle={branding?.platformTitle ?? "DAU LMS"}
      shortName={branding?.shortName ?? "DAU"}
    >
      <div className="space-y-6">
        <div
          className="rounded-2xl p-6 text-white shadow-sm"
          style={{ backgroundColor: course.bannerColor || "#d97724" }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider opacity-90">
                <span>
                  {course.code} {course.section ? `· ${course.section}` : ""}
                </span>
                {isLive && (
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold">
                    LIVE CLASS
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-2xl font-bold">{course.title}</h1>
              <p className="mt-1 text-xs text-white/90">
                {professors.length > 0
                  ? `Professors: ${professors.join(", ")}`
                  : "No professor assigned yet"}
              </p>
              {course.description && (
                <p className="mt-2 max-w-2xl text-xs text-white/85">{course.description}</p>
              )}
            </div>

            {canManage && course.joinCode && (
              <div className="rounded-xl bg-black/20 px-3.5 py-2 text-xs">
                <div className="text-[10px] uppercase tracking-wider opacity-80">
                  Class Join Code
                </div>
                <code className="font-mono text-base font-bold tracking-widest">
                  {course.joinCode}
                </code>
              </div>
            )}
          </div>
        </div>

        <CourseNavTabs courseId={courseId} canManage={canManage} isLive={isLive} />

        {children}
      </div>
    </AppShell>
  );
}
