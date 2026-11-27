import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { courses, instituteSettings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";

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
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course) notFound();

  const [branding] = await db
    .select()
    .from(instituteSettings)
    .where(eq(instituteSettings.id, 1))
    .limit(1);

  const tabs = [
    { href: `/courses/${courseId}`, label: "Stream" },
    { href: `/courses/${courseId}/classwork`, label: "Classwork" },
    { href: `/courses/${courseId}/people`, label: "People" },
  ];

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
          <div className="text-xs font-semibold uppercase tracking-wider opacity-90">
            {course.code} {course.section ? `· ${course.section}` : ""}
          </div>
          <h1 className="mt-1 text-2xl font-bold">{course.title}</h1>
          {course.joinCode && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-black/20 px-3 py-1 text-xs font-medium">
              <span>Join Code:</span>
              <code className="font-mono font-bold tracking-wider">{course.joinCode}</code>
            </div>
          )}
        </div>

        <nav className="flex items-center gap-2 border-b border-line pb-2">
          {tabs.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className="rounded-lg px-3.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {children}
      </div>
    </AppShell>
  );
}
