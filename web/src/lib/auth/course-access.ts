import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { courseEnrollments, courses } from "@/db/schema";
import { isAdminRole, type SessionUser } from "./session";

export type CourseRole = "instructor" | "co_instructor" | "ta" | "student" | "auditor";

export type CourseAccess = {
  course: typeof courses.$inferSelect;
  isAdmin: boolean;
  enrollment: typeof courseEnrollments.$inferSelect | null;
  courseRole: CourseRole | null;
  isInstructor: boolean;
  canManage: boolean;
  canAccess: boolean;
};

export function isTeachingCourseRole(role: string | null | undefined): boolean {
  return role === "instructor" || role === "co_instructor" || role === "ta";
}

export async function getCourseAccess(
  courseId: string,
  user: SessionUser,
): Promise<CourseAccess | null> {
  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1);

  if (!course) return null;

  const isAdmin = isAdminRole(user.role);

  const [enrollment] = await db
    .select()
    .from(courseEnrollments)
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.userId, user.id),
        eq(courseEnrollments.status, "active"),
      ),
    )
    .limit(1);

  const courseRole = enrollment ? (enrollment.courseRole as CourseRole) : null;
  const isInstructor = isTeachingCourseRole(courseRole);
  const canManage = isAdmin || isInstructor;
  const canAccess = isAdmin || Boolean(enrollment);

  return {
    course,
    isAdmin,
    enrollment: enrollment ?? null,
    courseRole,
    isInstructor,
    canManage,
    canAccess,
  };
}
