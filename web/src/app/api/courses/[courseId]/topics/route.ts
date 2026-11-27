import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courseTopics } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";

const topicSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().nullable(),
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

  const topics = await db
    .select()
    .from(courseTopics)
    .where(eq(courseTopics.courseId, courseId))
    .orderBy(asc(courseTopics.position), asc(courseTopics.createdAt));

  return NextResponse.json({ topics });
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

  const body = await req.json().catch(() => null);
  const parsed = topicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid topic" }, { status: 400 });
  }

  const existing = await db
    .select({ id: courseTopics.id })
    .from(courseTopics)
    .where(eq(courseTopics.courseId, courseId));

  const [created] = await db
    .insert(courseTopics)
    .values({
      courseId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      position: existing.length,
    })
    .returning();

  return NextResponse.json({ topic: created }, { status: 201 });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const topicId = searchParams.get("topicId");
  if (!topicId) return NextResponse.json({ error: "Missing topicId" }, { status: 400 });

  await db
    .delete(courseTopics)
    .where(and(eq(courseTopics.id, topicId), eq(courseTopics.courseId, courseId)));

  return NextResponse.json({ deleted: true });
}
