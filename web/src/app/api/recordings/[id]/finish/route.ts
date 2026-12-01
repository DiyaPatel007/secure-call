// POST /api/recordings/:id/finish  { durationSeconds }
// The host stopped recording (or left): turn off everyone's banner and build the final file
// in the background.
import { after, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";
import { parseMeta, rooms } from "@/server/livekit";
import { finalizeRecording } from "@/lib/recordings/process";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const duration = Number(body?.durationSeconds);

  const [rec] = await db.select().from(recordings).where(eq(recordings.id, id)).limit(1);
  if (!rec || rec.createdBy !== user.id) return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  if (rec.status !== "recording") return NextResponse.json({ ok: true, status: rec.status }); // already finished

  await db
    .update(recordings)
    .set({
      status: "processing",
      endedAt: new Date(),
      durationSeconds: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    })
    .where(eq(recordings.id, id));

  // Turn the banner off (the meeting may already be over: then there's nothing to update).
  try {
    const [lkRoom] = await rooms().listRooms([rec.roomCode]);
    if (lkRoom) {
      await rooms().updateRoomMetadata(rec.roomCode, JSON.stringify({ ...parseMeta(lkRoom.metadata), recording: false }));
    }
  } catch {}

  after(() => finalizeRecording(id));
  await logAudit({ actorId: user.id, action: "recording.stop", targetType: "recording", targetId: id, req });
  return NextResponse.json({ ok: true, status: "processing" });
}
