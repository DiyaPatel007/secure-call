import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceRecords,
  attendanceSessions,
  courseEnrollments,
  courseLiveSessions,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { CourseAttendanceClient } from "@/components/lms/CourseAttendanceClient";

export const instant = false;

export default async function CourseAttendancePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  const [sessions, liveRows, students] = await Promise.all([
    db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.courseId, courseId))
      .orderBy(desc(attendanceSessions.startedAt)),
    db
      .select()
      .from(courseLiveSessions)
      .where(
        and(
          eq(courseLiveSessions.courseId, courseId),
          eq(courseLiveSessions.status, "live"),
        ),
      )
      .orderBy(desc(courseLiveSessions.createdAt))
      .limit(1),
    access.canManage
      ? db
          .select({
            id: users.id,
            fullName: users.fullName,
            studentRollNo: users.studentRollNo,
          })
          .from(courseEnrollments)
          .innerJoin(users, eq(courseEnrollments.userId, users.id))
          .where(
            and(
              eq(courseEnrollments.courseId, courseId),
              eq(courseEnrollments.courseRole, "student"),
              eq(courseEnrollments.status, "active"),
            ),
          )
          .orderBy(asc(users.fullName))
      : Promise.resolve([]),
  ]);

  const sessionIds = sessions.map((s) => s.id);
  const records =
    sessionIds.length > 0
      ? access.canManage
        ? await db
            .select({
              sessionId: attendanceRecords.sessionId,
              studentId: attendanceRecords.studentId,
              status: attendanceRecords.status,
              joinedAt: attendanceRecords.joinedAt,
              leftAt: attendanceRecords.leftAt,
              durationSeconds: attendanceRecords.durationSeconds,
            })
            .from(attendanceRecords)
            .where(inArray(attendanceRecords.sessionId, sessionIds))
        : await db
            .select({
              sessionId: attendanceRecords.sessionId,
              studentId: attendanceRecords.studentId,
              status: attendanceRecords.status,
              joinedAt: attendanceRecords.joinedAt,
              leftAt: attendanceRecords.leftAt,
              durationSeconds: attendanceRecords.durationSeconds,
            })
            .from(attendanceRecords)
            .where(
              and(
                inArray(attendanceRecords.sessionId, sessionIds),
                eq(attendanceRecords.studentId, user.id),
              ),
            )
      : [];

  return (
    <CourseAttendanceClient
      courseId={courseId}
      canManage={access.canManage}
      currentUserId={user.id}
      initialSessions={sessions.map((s) => ({
        id: s.id,
        title: s.title,
        mode: s.mode,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt ? s.endedAt.toISOString() : null,
      }))}
      initialRecords={records.map((r) => ({
        ...r,
        joinedAt: r.joinedAt?.toISOString() ?? null,
        leftAt: r.leftAt?.toISOString() ?? null,
      }))}
      students={students}
      activeLive={
        liveRows[0]
          ? {
              id: liveRows[0].id,
              roomCode: liveRows[0].roomCode,
              title: liveRows[0].title,
              status: liveRows[0].status,
              createdAt: liveRows[0].createdAt.toISOString(),
            }
          : null
      }
    />
  );
}
