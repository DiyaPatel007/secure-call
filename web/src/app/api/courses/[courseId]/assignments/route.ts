import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assignments } from "@/db/schema";
import { getCurrentUser, isFacultyOrAdmin } from "@/lib/auth/session";

const createSchema = z.object({
  title: z.string().trim().min(2).max(160),
  instructionsMd: z.string().optional(),
  maxPoints: z.number().int().min(1).max(10000).default(100),
  dueAt: z.string().optional().nullable(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const rows = await db
    .select()
    .from(assignments)
    .where(eq(assignments.courseId, courseId))
    .orderBy(desc(assignments.createdAt));

  return NextResponse.json({ assignments: rows });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const user = await getCurrentUser();
  if (!user || !isFacultyOrAdmin(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { courseId } = await params;
  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid assignment" },
      { status: 400 },
    );
  }

  const [created] = await db
    .insert(assignments)
    .values({
      courseId,
      title: parsed.data.title,
      instructionsMd: parsed.data.instructionsMd ?? null,
      maxPoints: parsed.data.maxPoints,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
    })
    .returning();

  return NextResponse.json({ assignment: created }, { status: 201 });
}
