import { NextResponse } from "next/server";
import { WebhookReceiver } from "livekit-server-sdk";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceRecords,
  attendanceSessions,
  courseLiveSessions,
  users,
} from "@/db/schema";

export async function POST(req: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY ?? "devkey";
  const apiSecret =
    process.env.LIVEKIT_API_SECRET ??
    "dev-only-secret-change-me-before-deploying-0001";

  const receiver = new WebhookReceiver(apiKey, apiSecret);
  const body = await req.text();
  const authHeader = req.headers.get("authorization") ?? undefined;

  let event;
  try {
    event = await receiver.receive(body, authHeader);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  const roomName = event.room?.name;
  const identity = event.participant?.identity;
  if (!roomName || !identity) {
    return NextResponse.json({ ok: true });
  }

  const [liveSession] = await db
    .select()
    .from(courseLiveSessions)
    .where(eq(courseLiveSessions.roomCode, roomName))
    .limit(1);

  if (!liveSession) {
    return NextResponse.json({ ok: true });
  }

  const [attSession] = await db
    .select()
    .from(attendanceSessions)
    .where(eq(attendanceSessions.liveSessionId, liveSession.id))
    .limit(1);

  if (!attSession) {
    return NextResponse.json({ ok: true });
  }

  const [student] = await db
    .select()
    .from(users)
    .where(eq(users.id, identity))
    .limit(1);

  if (!student) {
    return NextResponse.json({ ok: true });
  }

  const now = new Date();
  if (event.event === "participant_joined") {
    await db
      .insert(attendanceRecords)
      .values({
        sessionId: attSession.id,
        studentId: student.id,
        status: "present",
        joinedAt: now,
      })
      .onConflictDoNothing();
  } else if (event.event === "participant_left") {
    const [existing] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, attSession.id),
          eq(attendanceRecords.studentId, student.id),
        ),
      )
      .limit(1);

    if (existing?.joinedAt) {
      const addedSeconds = Math.max(
        0,
        Math.floor((now.getTime() - existing.joinedAt.getTime()) / 1000),
      );
      await db
        .update(attendanceRecords)
        .set({
          leftAt: now,
          durationSeconds: existing.durationSeconds + addedSeconds,
        })
        .where(eq(attendanceRecords.id, existing.id));
    }
  }

  return NextResponse.json({ ok: true });
}
