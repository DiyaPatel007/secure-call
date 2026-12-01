// GET /api/recordings/:id/media[?download=1]
// Streams the recording to the video player. Supports HTTP Range requests, so the player can
// jump to any point of a long lecture without downloading everything before it.
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewRecording } from "@/lib/recordings/access";
import { storage, type ByteRange } from "@/lib/storage";

function parseRange(header: string | null, size: number): ByteRange | "invalid" | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return "invalid";
  let start: number;
  let end: number;
  if (m[1] === "") {
    start = Math.max(0, size - Number(m[2])); // "bytes=-500": the last 500 bytes
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start <= end && start < size ? { start, end } : "invalid";
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const [rec] = await db.select().from(recordings).where(eq(recordings.id, id)).limit(1);
  if (!rec || !(await canViewRecording(user, rec))) return new Response("Not found", { status: 404 });
  if (rec.status !== "ready" || !rec.storageKey) return new Response("Recording not ready yet", { status: 409 });

  const size = await storage().size(rec.storageKey);
  if (size === null) return new Response("Recording file missing", { status: 404 });

  const range = parseRange(req.headers.get("range"), size);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const object = await storage().get(rec.storageKey, range ?? undefined);
  if (!object) return new Response("Recording file missing", { status: 404 });

  const download = new URL(req.url).searchParams.get("download") === "1";
  const safeName = rec.title.replace(/[^\w .-]+/g, "_").slice(0, 80) || "recording";
  const headers = new Headers({
    "Content-Type": rec.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}.webm"`,
  });
  const body = Readable.toWeb(object.body) as ReadableStream;
  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    return new Response(body, { status: 206, headers });
  }
  headers.set("Content-Length", String(size));
  return new Response(body, { status: 200, headers });
}
