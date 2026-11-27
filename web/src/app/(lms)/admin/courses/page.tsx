import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  academicTerms,
  cohorts,
  courseEnrollments,
  courses,
  departments,
  users,
} from "@/db/schema";
import { CoursesAdminManager } from "@/components/admin/CoursesAdminManager";

export const instant = false;

export default async function AdminCoursesPage() {
  const [courseRows, enrollmentRows, allUsers, deptList, termList, cohortList] =
    await Promise.all([
      db
        .select({
          id: courses.id,
          code: courses.code,
          title: courses.title,
          section: courses.section,
          description: courses.description,
          joinCode: courses.joinCode,
          bannerColor: courses.bannerColor,
          isArchived: courses.isArchived,
          departmentId: courses.departmentId,
          termId: courses.termId,
          createdAt: courses.createdAt,
        })
        .from(courses)
        .orderBy(desc(courses.createdAt)),
      db
        .select({
          courseId: courseEnrollments.courseId,
          userId: users.id,
          fullName: users.fullName,
          email: users.email,
          studentRollNo: users.studentRollNo,
          courseRole: courseEnrollments.courseRole,
        })
        .from(courseEnrollments)
        .innerJoin(users, eq(courseEnrollments.userId, users.id))
        .where(eq(courseEnrollments.status, "active")),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          username: users.username,
          studentRollNo: users.studentRollNo,
          employeeId: users.employeeId,
          role: users.role,
        })
        .from(users)
        .where(eq(users.status, "active"))
        .orderBy(asc(users.fullName)),
      db.select({ id: departments.id, code: departments.code, name: departments.name }).from(departments).orderBy(departments.code),
      db.select({ id: academicTerms.id, code: academicTerms.code, name: academicTerms.name }).from(academicTerms).orderBy(desc(academicTerms.startDate)),
      db.select({ id: cohorts.id, name: cohorts.name }).from(cohorts).orderBy(cohorts.name),
    ]);

  const metaByCourse = new Map<
    string,
    {
      instructors: Array<{ id: string; fullName: string; email: string; courseRole: string }>;
      studentCount: number;
    }
  >();

  for (const row of enrollmentRows) {
    const entry = metaByCourse.get(row.courseId) ?? { instructors: [], studentCount: 0 };
    if (
      row.courseRole === "instructor" ||
      row.courseRole === "co_instructor" ||
      row.courseRole === "ta"
    ) {
      entry.instructors.push({
        id: row.userId,
        fullName: row.fullName,
        email: row.email,
        courseRole: row.courseRole,
      });
    } else if (row.courseRole === "student") {
      entry.studentCount++;
    }
    metaByCourse.set(row.courseId, entry);
  }

  const initialCourses = courseRows.map((c) => {
    const meta = metaByCourse.get(c.id) ?? { instructors: [], studentCount: 0 };
    return {
      ...c,
      createdAt: c.createdAt.toISOString(),
      instructors: meta.instructors,
      studentCount: meta.studentCount,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Courses &amp; Enrollment Console</h1>
        <p className="mt-1 text-sm text-muted">
          Create courses, assign professors, and enroll students individually, in bulk, or by cohort.
        </p>
      </div>

      <CoursesAdminManager
        initialCourses={initialCourses}
        users={allUsers}
        departments={deptList}
        terms={termList}
        cohorts={cohortList}
      />
    </div>
  );
}
