// GET  /api/notes[?courseId=…]   the signed-in user's own notes (notes are private)
// POST /api/notes                { title, bodyMd?, courseId? }
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courses, notes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";

const createSchema = z.object({
  title: z.string().trim().min(1, "Give the note a title").max(160),
  bodyMd: z.string().max(50_000).default(""),
  courseId: z.string().uuid().optional().nullable(),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const courseId = new URL(req.url).searchParams.get("courseId");

  const rows = await db
    .select({
      id: notes.id,
      title: notes.title,
      bodyMd: notes.bodyMd,
      courseId: notes.courseId,
      courseCode: courses.code,
      updatedAt: notes.updatedAt,
    })
    .from(notes)
    .leftJoin(courses, eq(notes.courseId, courses.id))
    .where(and(eq(notes.userId, user.id), courseId ? eq(notes.courseId, courseId) : undefined))
    .orderBy(desc(notes.updatedAt))
    .limit(500);

  return NextResponse.json({ notes: rows });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid note" }, { status: 400 });
  }
  if (parsed.data.courseId) {
    const access = await getCourseAccess(parsed.data.courseId, user);
    if (!access?.canAccess) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const [note] = await db
    .insert(notes)
    .values({
      userId: user.id,
      title: parsed.data.title,
      bodyMd: parsed.data.bodyMd,
      courseId: parsed.data.courseId ?? null,
    })
    .returning();
  return NextResponse.json({ note }, { status: 201 });
}
