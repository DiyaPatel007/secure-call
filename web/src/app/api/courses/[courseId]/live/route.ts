import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { attendanceSessions, courseLiveSessions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { config, defaultsFor, hostKeyFor, newRoomCode, rooms } from "@/server/livekit";

const startLiveSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  waitingRoom: z.boolean().default(true),
});

const endLiveSchema = z.object({
  sessionId: z.string().uuid(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sessions = await db
    .select()
    .from(courseLiveSessions)
    .where(eq(courseLiveSessions.courseId, courseId))
    .orderBy(desc(courseLiveSessions.createdAt))
    .limit(20);

  return NextResponse.json({ sessions });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const parsed = startLiveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid live session request" }, { status: 400 });
  }

  const title = parsed.data.title || `${access.course.code}: ${access.course.title}`;
  const meta = defaultsFor("lecture", title);
  meta.waitingRoom = parsed.data.waitingRoom;
  const room = newRoomCode();

  try {
    await rooms().createRoom({
      name: room,
      maxParticipants: config.maxParticipants(),
      emptyTimeout: 60 * 60,
      departureTimeout: 5 * 60,
      metadata: JSON.stringify(meta),
    });
  } catch (e) {
    console.error("createRoom failed", e);
    return NextResponse.json({ error: "Could not reach the video server." }, { status: 502 });
  }

  const [liveSession] = await db
    .insert(courseLiveSessions)
    .values({
      courseId,
      roomCode: room,
      title,
      startedBy: user.id,
      status: "live",
    })
    .returning();

  const [attendanceSession] = await db
    .insert(attendanceSessions)
    .values({
      courseId,
      title,
      mode: "live_e2ee",
      liveSessionId: liveSession.id,
    })
    .returning();

  return NextResponse.json(
    {
      liveSession,
      attendanceSession,
      room,
      hostKey: hostKeyFor(room),
      title,
    },
    { status: 201 },
  );
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = endLiveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid sessionId" }, { status: 400 });
  }

  const [updated] = await db
    .update(courseLiveSessions)
    .set({ status: "ended" })
    .where(
      and(
        eq(courseLiveSessions.id, parsed.data.sessionId),
        eq(courseLiveSessions.courseId, courseId),
      ),
    )
    .returning();

  await db
    .update(attendanceSessions)
    .set({ endedAt: new Date() })
    .where(eq(attendanceSessions.liveSessionId, parsed.data.sessionId));

  return NextResponse.json({ liveSession: updated });
}
