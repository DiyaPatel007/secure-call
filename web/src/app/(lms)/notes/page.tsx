import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { courseEnrollments, courses } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { NotesClient } from "@/components/notes/NotesClient";

export const instant = false;

export default async function NotesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/notes");

  const myCourses = await db
    .select({ id: courses.id, code: courses.code, title: courses.title })
    .from(courseEnrollments)
    .innerJoin(courses, eq(courseEnrollments.courseId, courses.id))
    .where(and(eq(courseEnrollments.userId, user.id), eq(courseEnrollments.status, "active")))
    .orderBy(asc(courses.code));

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <h1 className="erp-title text-2xl font-bold text-ink">My notes</h1>
          <p className="mt-1 text-sm text-muted">
            Private study notes: only you can see them. Link a note to a course to keep them organised.
          </p>
        </div>
        <NotesClient courses={myCourses} />
      </div>
    </AppShell>
  );
}
