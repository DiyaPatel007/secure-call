import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  courseEnrollments,
  courseLiveSessions,
  courses,
  instituteSettings,
  submissions,
  users,
} from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { isTeachingCourseRole } from "@/lib/auth/course-access";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardClient } from "@/components/lms/DashboardClient";

export const instant = false;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/dashboard");
  }

  const isAdmin = isAdminRole(user.role);

  const [branding, rawCourses, facultyUsers] = await Promise.all([
    db
      .select()
      .from(instituteSettings)
      .where(eq(instituteSettings.id, 1))
      .limit(1)
      .then((r) => r[0]),
    isAdmin
      ? db
          .select({
            id: courses.id,
            code: courses.code,
            title: courses.title,
            section: courses.section,
            description: courses.description,
            bannerColor: courses.bannerColor,
            joinCode: courses.joinCode,
            isArchived: courses.isArchived,
          })
          .from(courses)
          .where(eq(courses.isArchived, false))
          .orderBy(desc(courses.createdAt))
          .limit(100)
      : db
          .select({
            id: courses.id,
            code: courses.code,
            title: courses.title,
            section: courses.section,
            description: courses.description,
            bannerColor: courses.bannerColor,
            joinCode: courses.joinCode,
            isArchived: courses.isArchived,
            courseRole: courseEnrollments.courseRole,
          })
          .from(courseEnrollments)
          .innerJoin(courses, eq(courseEnrollments.courseId, courses.id))
          .where(
            and(
              eq(courseEnrollments.userId, user.id),
              eq(courseEnrollments.status, "active"),
              eq(courses.isArchived, false),
            ),
          )
          .orderBy(desc(courses.createdAt)),
    isAdmin
      ? db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            role: users.role,
          })
          .from(users)
          .where(eq(users.status, "active"))
          .orderBy(asc(users.fullName))
      : Promise.resolve([]),
  ]);

  const courseIds = rawCourses.map((c) => c.id);

  let enrollmentRows: Array<{
    courseId: string;
    userId: string;
    fullName: string;
    courseRole: string;
  }> = [];
  let assignmentRows: Array<{
    id: string;
    courseId: string;
    title: string;
    dueAt: Date | null;
    maxPoints: number;
  }> = [];
  let liveRows: Array<{ courseId: string }> = [];
  let studentSubRows: Array<{
    assignmentId: string;
    status: string;
    score: number | null;
  }> = [];
  let pendingReviewRows: Array<{
    assignmentId: string;
    courseId: string;
    assignmentTitle: string;
    studentName: string;
    status: string;
  }> = [];

  if (courseIds.length > 0) {
    [enrollmentRows, assignmentRows, liveRows] = await Promise.all([
      db
        .select({
          courseId: courseEnrollments.courseId,
          userId: users.id,
          fullName: users.fullName,
          courseRole: courseEnrollments.courseRole,
        })
        .from(courseEnrollments)
        .innerJoin(users, eq(courseEnrollments.userId, users.id))
        .where(
          and(
            inArray(courseEnrollments.courseId, courseIds),
            eq(courseEnrollments.status, "active"),
          ),
        ),
      db
        .select({
          id: assignments.id,
          courseId: assignments.courseId,
          title: assignments.title,
          dueAt: assignments.dueAt,
          maxPoints: assignments.maxPoints,
        })
        .from(assignments)
        .where(inArray(assignments.courseId, courseIds))
        .orderBy(asc(assignments.dueAt), desc(assignments.createdAt)),
      db
        .select({ courseId: courseLiveSessions.courseId })
        .from(courseLiveSessions)
        .where(
          and(
            inArray(courseLiveSessions.courseId, courseIds),
            eq(courseLiveSessions.status, "live"),
          ),
        ),
    ]);

    const assignmentIds = assignmentRows.map((a) => a.id);
    if (assignmentIds.length > 0) {
      if (user.role === "student" || user.role === "staff") {
        studentSubRows = await db
          .select({
            assignmentId: submissions.assignmentId,
            status: submissions.status,
            score: submissions.score,
          })
          .from(submissions)
          .where(
            and(
              inArray(submissions.assignmentId, assignmentIds),
              eq(submissions.studentId, user.id),
            ),
          );
      } else {
        const teachingCourseIds = new Set(
          rawCourses
            .filter((c) => isAdmin || isTeachingCourseRole((c as { courseRole?: string }).courseRole))
            .map((c) => c.id),
        );
        const teachingAssignmentIds = assignmentRows
          .filter((a) => teachingCourseIds.has(a.courseId))
          .map((a) => a.id);

        if (teachingAssignmentIds.length > 0) {
          pendingReviewRows = await db
            .select({
              assignmentId: submissions.assignmentId,
              courseId: assignments.courseId,
              assignmentTitle: assignments.title,
              studentName: users.fullName,
              status: submissions.status,
            })
            .from(submissions)
            .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
            .innerJoin(users, eq(submissions.studentId, users.id))
            .where(
              and(
                inArray(submissions.assignmentId, teachingAssignmentIds),
                inArray(submissions.status, ["turned_in", "late"]),
              ),
            )
            .limit(20);
        }
      }
    }
  }

  const liveCourseSet = new Set(liveRows.map((l) => l.courseId));
  const subByAssignment = new Map(studentSubRows.map((s) => [s.assignmentId, s]));

  const metaByCourse = new Map<
    string,
    {
      instructors: string[];
      studentCount: number;
      myRoleInCourse: string | null;
    }
  >();

  for (const row of enrollmentRows) {
    const entry = metaByCourse.get(row.courseId) ?? {
      instructors: [],
      studentCount: 0,
      myRoleInCourse: null,
    };
    if (row.userId === user.id) {
      entry.myRoleInCourse = row.courseRole;
    }
    if (isTeachingCourseRole(row.courseRole)) {
      entry.instructors.push(row.fullName);
    } else if (row.courseRole === "student") {
      entry.studentCount++;
    }
    metaByCourse.set(row.courseId, entry);
  }

  const assignmentsByCourse = new Map<
    string,
    Array<{ id: string; title: string; dueAt: string | null; maxPoints: number; status: string }>
  >();

  for (const a of assignmentRows) {
    const arr = assignmentsByCourse.get(a.courseId) ?? [];
    const sub = subByAssignment.get(a.id);
    arr.push({
      id: a.id,
      title: a.title,
      dueAt: a.dueAt ? a.dueAt.toISOString() : null,
      maxPoints: a.maxPoints,
      status: sub?.status ?? "assigned",
    });
    assignmentsByCourse.set(a.courseId, arr);
  }

  const courseCards = rawCourses.map((c) => {
    const meta = metaByCourse.get(c.id) ?? {
      instructors: [],
      studentCount: 0,
      myRoleInCourse: null,
    };
    const courseRole =
      "courseRole" in c && typeof c.courseRole === "string"
        ? c.courseRole
        : meta.myRoleInCourse;
    const courseAssignments = assignmentsByCourse.get(c.id) ?? [];
    return {
      id: c.id,
      code: c.code,
      title: c.title,
      section: c.section,
      description: c.description,
      bannerColor: c.bannerColor,
      joinCode: c.joinCode,
      courseRole,
      instructors: meta.instructors,
      studentCount: meta.studentCount,
      isLive: liveCourseSet.has(c.id),
      upcomingAssignments: courseAssignments.slice(0, 2),
    };
  });

  const courseLookup = new Map(courseCards.map((c) => [c.id, c]));

  const todoItems =
    user.role === "student" || user.role === "staff"
      ? assignmentRows
          .map((a) => {
            const sub = subByAssignment.get(a.id);
            const course = courseLookup.get(a.courseId);
            return {
              id: a.id,
              courseId: a.courseId,
              courseCode: course?.code ?? "",
              courseTitle: course?.title ?? "",
              title: a.title,
              dueAt: a.dueAt ? a.dueAt.toISOString() : null,
              maxPoints: a.maxPoints,
              status: sub?.status ?? "assigned",
              score: sub?.score ?? null,
            };
          })
          .filter((t) => t.status === "assigned" || t.status === "draft")
          .slice(0, 6)
      : [];

  const reviewItems = pendingReviewRows.map((r) => {
    const course = courseLookup.get(r.courseId);
    return {
      ...r,
      courseCode: course?.code ?? "",
    };
  });

  const professorOptions = facultyUsers.filter(
    (u) => u.role === "faculty" || u.role === "admin" || u.role === "super_admin",
  );

  return (
    <AppShell
      user={user}
      platformTitle={branding?.platformTitle ?? "DAU LMS"}
      shortName={branding?.shortName ?? "DAU"}
    >
      <DashboardClient
        user={{ id: user.id, fullName: user.fullName, role: user.role }}
        courses={courseCards}
        todoItems={todoItems}
        reviewItems={reviewItems}
        professorOptions={professorOptions}
      />
    </AppShell>
  );
}
