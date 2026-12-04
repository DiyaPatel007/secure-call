import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courseFiles, courseMaterials } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";
import { removeStoredFiles } from "@/lib/files";

const materialSchema = z.object({
  title: z.string().trim().min(1).max(160),
  descriptionMd: z.string().trim().max(4000).optional().nullable(),
  topicId: z.string().uuid().optional().nullable(),
  externalLinks: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        url: z.string().trim().url(),
      }),
    )
    .default([]),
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

  const materials = await db
    .select()
    .from(courseMaterials)
    .where(eq(courseMaterials.courseId, courseId))
    .orderBy(desc(courseMaterials.createdAt));

  return NextResponse.json({ materials });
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
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = materialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid material" },
      { status: 400 },
    );
  }

  const [created] = await db
    .insert(courseMaterials)
    .values({
      courseId,
      topicId: parsed.data.topicId || null,
      title: parsed.data.title,
      descriptionMd: parsed.data.descriptionMd || null,
      externalLinks: parsed.data.externalLinks,
      createdBy: user.id,
    })
    .returning();

  return NextResponse.json({ material: created }, { status: 201 });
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
  const materialId = searchParams.get("materialId");
  if (!materialId) return NextResponse.json({ error: "Missing materialId" }, { status: 400 });

  const files = await db
    .select({ storageKey: courseFiles.storageKey })
    .from(courseFiles)
    .where(and(eq(courseFiles.materialId, materialId), eq(courseFiles.courseId, courseId)));
  await db
    .delete(courseMaterials)
    .where(and(eq(courseMaterials.id, materialId), eq(courseMaterials.courseId, courseId)));
  await removeStoredFiles(files.map((f) => f.storageKey));

  return NextResponse.json({ deleted: true });
}
