// POST /api/recordings  { room, hostKey }  -> start recording a meeting (host only)
// GET  /api/recordings[?courseId=]         -> recordings the signed-in user may watch
import { after, NextResponse } from "next/server";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courseEnrollments, courseLiveSessions, courses, recordings, users } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { isTeachingCourseRole } from "@/lib/auth/course-access";
import { logAudit } from "@/lib/audit";
import { isHost, parseMeta, ROOM_PATTERN, rooms } from "@/server/livekit";
import { MAX_CHUNK_BYTES, maxRecordingBytes } from "@/lib/recordings/access";
import { claimInterruptedProcessing, claimStaleRecordings, finalizeRecording } from "@/lib/recordings/process";

const startSchema = z.object({
  room: z.string().regex(ROOM_PATTERN),
  hostKey: z.string().length(32),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to record (the recording is saved to your account)." }, { status: 401 });
  if (user.role === "student") return NextResponse.json({ error: "Only faculty and staff can record." }, { status: 403 });

  const parsed = startSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { room, hostKey } = parsed.data;
  if (!isHost(room, hostKey)) return NextResponse.json({ error: "Only the meeting host can record." }, { status: 403 });

  const [lkRoom] = await rooms().listRooms([room]).catch(() => []);
  if (!lkRoom) return NextResponse.json({ error: "This meeting is not running." }, { status: 404 });
  const meta = parseMeta(lkRoom.metadata);

  // A recording of this room still marked "recording" (e.g. the host reloaded the page) is
  // finished with what it has, and a new one starts.
  const previous = await db
    .update(recordings)
    .set({ status: "processing", endedAt: new Date() })
    .where(and(eq(recordings.roomCode, room), eq(recordings.status, "recording")))
    .returning({ id: recordings.id });
  for (const p of previous) after(() => finalizeRecording(p.id));

  // Course live class? Then the course's members may watch the recording.
  const [live] = await db
    .select({ courseId: courseLiveSessions.courseId })
    .from(courseLiveSessions)
    .where(and(eq(courseLiveSessions.roomCode, room), eq(courseLiveSessions.status, "live")))
    .limit(1);

  const [rec] = await db
    .insert(recordings)
    .values({
      roomCode: room,
      title: meta.title,
      kind: meta.kind,
      courseId: live?.courseId ?? null,
      createdBy: user.id,
      lastChunkAt: new Date(),
    })
    .returning();

  // Everyone in the meeting (and anyone joining later) sees the "Recording" banner.
  await rooms().updateRoomMetadata(room, JSON.stringify({ ...meta, recording: true }));
  await logAudit({ actorId: user.id, action: "recording.start", targetType: "recording", targetId: rec.id, metadata: { room, title: meta.title }, req });

  return NextResponse.json(
    { id: rec.id, maxChunkBytes: MAX_CHUNK_BYTES, maxBytes: maxRecordingBytes() },
    { status: 201 },
  );
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Housekeeping: finish recordings whose host disappeared, retry interrupted processing.
  const stale = [...(await claimStaleRecordings()), ...(await claimInterruptedProcessing())];
  for (const id of new Set(stale)) after(() => finalizeRecording(id));

  const courseId = new URL(req.url).searchParams.get("courseId");

  const isAdmin = isAdminRole(user.role);
  const mine = await db
    .select({ courseId: courseEnrollments.courseId, courseRole: courseEnrollments.courseRole })
    .from(courseEnrollments)
    .where(and(eq(courseEnrollments.userId, user.id), eq(courseEnrollments.status, "active")));
  const teaching = new Set(mine.filter((m) => isTeachingCourseRole(m.courseRole)).map((m) => m.courseId));

  let visibility;
  if (isAdmin) {
    visibility = undefined;
  } else {
    const courseIds = mine.map((m) => m.courseId);
    visibility = courseIds.length
      ? or(eq(recordings.createdBy, user.id), inArray(recordings.courseId, courseIds))
      : eq(recordings.createdBy, user.id);
  }

  const rows = await db
    .select({
      id: recordings.id,
      title: recordings.title,
      kind: recordings.kind,
      status: recordings.status,
      sizeBytes: recordings.sizeBytes,
      durationSeconds: recordings.durationSeconds,
      startedAt: recordings.startedAt,
      courseId: recordings.courseId,
      courseCode: courses.code,
      courseTitle: courses.title,
      createdBy: recordings.createdBy,
      createdByName: users.fullName,
    })
    .from(recordings)
    .leftJoin(courses, eq(recordings.courseId, courses.id))
    .leftJoin(users, eq(recordings.createdBy, users.id))
    .where(and(visibility, courseId ? eq(recordings.courseId, courseId) : undefined))
    .orderBy(desc(recordings.startedAt))
    .limit(200);

  // canDelete mirrors canDeleteRecording(): recorder, the course teachers, admins.
  return NextResponse.json({
    recordings: rows.map(({ createdBy, ...r }) => ({
      ...r,
      canDelete: isAdmin || createdBy === user.id || (!!r.courseId && teaching.has(r.courseId)),
    })),
  });
}
