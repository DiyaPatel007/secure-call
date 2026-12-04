// PATCH  /api/notes/:noteId   { title?, bodyMd?, courseId? }
// DELETE /api/notes/:noteId
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { notes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";

const patchSchema = z.object({
  title: z.string().trim().min(1, "Give the note a title").max(160).optional(),
  bodyMd: z.string().max(50_000).optional(),
  courseId: z.string().uuid().nullable().optional(),
});

function validId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ noteId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { noteId } = await params;
  if (!validId(noteId)) return NextResponse.json({ error: "Note not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid note" }, { status: 400 });
  }
  if (parsed.data.courseId) {
    const access = await getCourseAccess(parsed.data.courseId, user);
    if (!access?.canAccess) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const [note] = await db
    .update(notes)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(notes.id, noteId), eq(notes.userId, user.id)))
    .returning();
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ note });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ noteId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { noteId } = await params;
  if (!validId(noteId)) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  await db.delete(notes).where(and(eq(notes.id, noteId), eq(notes.userId, user.id)));
  return NextResponse.json({ deleted: true });
}
