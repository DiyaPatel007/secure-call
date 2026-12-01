import "server-only";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { courseEnrollments, notifications, recordings } from "@/db/schema";
import { storage } from "@/lib/storage";
import { chunkKey, finalKey, recordingPrefix } from "./access";

// Turns the uploaded 10-second pieces into one playable file:
//  1. join the pieces in order (MediaRecorder pieces are one continuous WebM stream),
//  2. "remux" with ffmpeg (copy, no re-encoding: seconds, not minutes) so the file gets a duration
//     and an index, which players need for seeking. Without ffmpeg (e.g. `npm run dev` on Windows)
//     the joined file is kept as it is: it plays, but seeking may be limited.
//  3. store the result, delete the pieces, tell the course members.
export async function finalizeRecording(id: string): Promise<void> {
  const [rec] = await db.select().from(recordings).where(eq(recordings.id, id)).limit(1);
  if (!rec || rec.status !== "processing") return;

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), `rec-${id.slice(0, 8)}-`));
  const joined = path.join(dir, "joined.webm");
  const remuxed = path.join(dir, "recording.webm");
  try {
    const out = fs.createWriteStream(joined);
    let pieces = 0;
    for (let i = 0; i < rec.chunkCount; i++) {
      const part = await storage().get(chunkKey(id, i));
      if (!part) continue; // a piece lost in upload: skip it rather than lose the whole lecture
      await pipeline(part.body, out, { end: false });
      pieces++;
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    if (pieces === 0) throw new Error("No recorded video was uploaded.");

    const file = (await remux(joined, remuxed)) ? remuxed : joined;
    const size = (await fsp.stat(file)).size;
    await storage().put(finalKey(id), fs.createReadStream(file), { size, contentType: "video/webm" });

    // Remove the pieces (the whole chunks/ folder; works the same for disk and S3).
    await storage().deletePrefix(`recordings/${id}/chunks/`);

    await db
      .update(recordings)
      .set({ status: "ready", storageKey: finalKey(id), sizeBytes: size, error: null })
      .where(eq(recordings.id, id));
    await notifyCourse(rec);
  } catch (err) {
    console.error(`Recording ${id} failed:`, err);
    await db
      .update(recordings)
      .set({ status: "failed", error: err instanceof Error ? err.message : String(err) })
      .where(eq(recordings.id, id));
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

/** ffmpeg -c copy: rewrites the container only. Returns false if ffmpeg is missing or fails. */
function remux(input: string, output: string): Promise<boolean> {
  return new Promise((resolve) => {
    const ff = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-c", "copy", output]);
    ff.on("error", () => resolve(false)); // ffmpeg not installed
    ff.on("close", (code) => resolve(code === 0));
  });
}

async function notifyCourse(rec: typeof recordings.$inferSelect) {
  if (!rec.courseId) return;
  const members = await db
    .select({ userId: courseEnrollments.userId })
    .from(courseEnrollments)
    .where(and(eq(courseEnrollments.courseId, rec.courseId), eq(courseEnrollments.status, "active")));
  const targets = members.filter((m) => m.userId !== rec.createdBy);
  if (targets.length === 0) return;
  await db.insert(notifications).values(
    targets.map((m) => ({
      userId: m.userId,
      courseId: rec.courseId,
      type: "recording_ready",
      title: `Recording available: ${rec.title}`,
      body: "The class recording is ready to watch.",
      href: `/recordings/${rec.id}`,
    })),
  );
}

/** Deletes a recording's files and its database row. */
export async function deleteRecording(id: string): Promise<void> {
  await storage().deletePrefix(recordingPrefix(id));
  await db.delete(recordings).where(eq(recordings.id, id));
}

// If the host's browser closed while recording, "finish" is never called. Any recording that has
// received nothing for STALE_MINUTES is finished with what was uploaded. Returns the ids to process.
const STALE_MINUTES = 10;
export async function claimStaleRecordings(): Promise<string[]> {
  const cutoff = new Date(Date.now() - STALE_MINUTES * 60_000);
  const stale = await db
    .update(recordings)
    .set({ status: "processing", endedAt: new Date() })
    .where(and(eq(recordings.status, "recording"), lt(recordings.lastChunkAt, cutoff)))
    .returning({ id: recordings.id });
  return stale.map((r) => r.id);
}

/** Recordings left in "processing" (e.g. the server restarted mid-way) are processed again. */
export async function claimInterruptedProcessing(): Promise<string[]> {
  const cutoff = new Date(Date.now() - 30 * 60_000);
  const rows = await db
    .select({ id: recordings.id })
    .from(recordings)
    .where(and(eq(recordings.status, "processing"), lt(recordings.endedAt, cutoff)));
  return rows.map((r) => r.id);
}
