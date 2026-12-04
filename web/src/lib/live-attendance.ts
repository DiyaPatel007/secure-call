import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { attendanceRecords, attendanceSessions, courseEnrollments, courseLiveSessions } from "@/db/schema";

// Automatic attendance for live classes.
//
// A signed-in student who joins a course's live class gets the LiveKit identity "u_<userId>"
// (see /api/token). LiveKit then reports joins and leaves to /api/webhooks/livekit (signed with
// the API secret), and the host's "admit" action reports students let in from the waiting room.
// From these we keep one attendance record per student and live class:
//   joined within LATE_AFTER_MINUTES of the start -> present, later -> late
//   durationSeconds adds up every stretch the student was in the class.
// Teachers can still change any status by hand on the attendance page.

export const LATE_AFTER_MINUTES = 10;

const IDENTITY = /^u_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function memberIdentity(userId: string): string {
  return `u_${userId}`;
}

export function userIdFromIdentity(identity: string): string | null {
  return IDENTITY.exec(identity)?.[1] ?? null;
}

/** The live class running in this LiveKit room, if any, with its attendance session. */
export async function liveClassForRoom(roomCode: string) {
  const [row] = await db
    .select({ live: courseLiveSessions, attendance: attendanceSessions })
    .from(courseLiveSessions)
    .innerJoin(attendanceSessions, eq(attendanceSessions.liveSessionId, courseLiveSessions.id))
    .where(eq(courseLiveSessions.roomCode, roomCode))
    .limit(1);
  return row ?? null;
}

async function isActiveStudent(courseId: string, userId: string) {
  const [e] = await db
    .select({ id: courseEnrollments.id })
    .from(courseEnrollments)
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.userId, userId),
        eq(courseEnrollments.courseRole, "student"),
        eq(courseEnrollments.status, "active"),
      ),
    )
    .limit(1);
  return Boolean(e);
}

/** The student is now in the class (joined without a waiting room, or was admitted). */
export async function markJoined(roomCode: string, identity: string, at = new Date()) {
  const userId = userIdFromIdentity(identity);
  if (!userId) return;
  const found = await liveClassForRoom(roomCode);
  if (!found || found.attendance.endedAt) return;
  if (!(await isActiveStudent(found.live.courseId, userId))) return;

  const sessionId = found.attendance.id;
  const lateAfter = found.attendance.startedAt.getTime() + LATE_AFTER_MINUTES * 60_000;
  const status = at.getTime() > lateAfter ? "late" : "present";

  const [existing] = await db
    .select()
    .from(attendanceRecords)
    .where(and(eq(attendanceRecords.sessionId, sessionId), eq(attendanceRecords.studentId, userId)))
    .limit(1);

  if (!existing) {
    await db
      .insert(attendanceRecords)
      .values({ sessionId, studentId: userId, status, joinedAt: at })
      .onConflictDoNothing();
    return;
  }
  const inClass = existing.joinedAt && (!existing.leftAt || existing.leftAt < existing.joinedAt);
  if (inClass) return; // already counted (e.g. webhook and "admit" both reported the join)
  await db
    .update(attendanceRecords)
    .set({
      joinedAt: at,
      // A teacher's earlier "absent" no longer holds once the student turns up.
      ...(existing.status === "absent" ? { status } : {}),
    })
    .where(eq(attendanceRecords.id, existing.id));
}

/** The student left (or the class ended): add the time since they last joined. */
export async function markLeft(roomCode: string, identity: string, at = new Date()) {
  const userId = userIdFromIdentity(identity);
  if (!userId) return;
  const found = await liveClassForRoom(roomCode);
  if (!found) return;
  await closeRecords(found.attendance.id, at, userId);
}

/** The LiveKit room closed: close every open record and end the attendance session. */
export async function markRoomFinished(roomCode: string, at = new Date()) {
  const found = await liveClassForRoom(roomCode);
  if (!found) return;
  await closeRecords(found.attendance.id, at);
  await db
    .update(attendanceSessions)
    .set({ endedAt: at })
    .where(and(eq(attendanceSessions.id, found.attendance.id), isNull(attendanceSessions.endedAt)));
  await db.update(courseLiveSessions).set({ status: "ended" }).where(eq(courseLiveSessions.id, found.live.id));
}

async function closeRecords(sessionId: string, at: Date, studentId?: string) {
  const rows = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.sessionId, sessionId),
        studentId ? eq(attendanceRecords.studentId, studentId) : undefined,
      ),
    );
  for (const r of rows) {
    if (!r.joinedAt || (r.leftAt && r.leftAt >= r.joinedAt)) continue; // not in class right now
    const seconds = Math.max(0, Math.floor((at.getTime() - r.joinedAt.getTime()) / 1000));
    await db
      .update(attendanceRecords)
      .set({ leftAt: at, durationSeconds: r.durationSeconds + seconds })
      .where(eq(attendanceRecords.id, r.id));
  }
}
