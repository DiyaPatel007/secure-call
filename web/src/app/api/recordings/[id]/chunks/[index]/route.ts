// PUT /api/recordings/:id/chunks/:index   body: one ~10-second piece of WebM video
// The host's browser uploads a piece every 10 seconds while recording, so a crash loses at most
// the last few seconds. Retrying the same index just overwrites that piece.
import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { recordings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { storage } from "@/lib/storage";
import { chunkKey, MAX_CHUNK_BYTES, maxRecordingBytes } from "@/lib/recordings/access";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; index: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, index: rawIndex } = await params;
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index > 100_000) {
    return NextResponse.json({ error: "Invalid piece number" }, { status: 400 });
  }

  const [rec] = await db.select().from(recordings).where(eq(recordings.id, id)).limit(1);
  if (!rec || rec.createdBy !== user.id) return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  if (rec.status !== "recording") return NextResponse.json({ error: "This recording has already ended." }, { status: 409 });

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_CHUNK_BYTES) return NextResponse.json({ error: "Piece too large" }, { status: 413 });
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0) return NextResponse.json({ error: "Empty piece" }, { status: 400 });
  if (data.length > MAX_CHUNK_BYTES) return NextResponse.json({ error: "Piece too large" }, { status: 413 });
  if (rec.sizeBytes + data.length > maxRecordingBytes()) {
    return NextResponse.json({ error: "The recording reached its size limit." }, { status: 413 });
  }

  await storage().put(chunkKey(id, index), data, { contentType: "video/webm" });
  await db
    .update(recordings)
    .set({
      chunkCount: sql`greatest(${recordings.chunkCount}, ${index + 1})`,
      sizeBytes: sql`${recordings.sizeBytes} + ${data.length}`,
      lastChunkAt: new Date(),
    })
    .where(eq(recordings.id, id));

  return NextResponse.json({ ok: true });
}
