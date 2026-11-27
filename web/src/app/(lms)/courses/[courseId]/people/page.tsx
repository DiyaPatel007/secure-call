import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { courseEnrollments, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { CoursePeopleClient } from "@/components/lms/CoursePeopleClient";

export const instant = false;

export default async function CoursePeoplePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  const roster = await db
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      studentRollNo: users.studentRollNo,
      employeeId: users.employeeId,
      courseRole: courseEnrollments.courseRole,
    })
    .from(courseEnrollments)
    .innerJoin(users, eq(courseEnrollments.userId, users.id))
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.status, "active"),
      ),
    )
    .orderBy(asc(users.fullName));

  const canAssignProfessors =
    access.isAdmin || access.courseRole === "instructor";

  return (
    <CoursePeopleClient
      courseId={courseId}
      canManage={access.canManage}
      canAssignProfessors={canAssignProfessors}
      initialRoster={roster}
    />
  );
}
