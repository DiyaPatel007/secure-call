import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { submissions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";

const submitSchema = z.object({
  textContent: z.string().optional(),
  linkUrl: z.string().url().optional().or(z.literal("")),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ assignmentId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { assignmentId } = await params;
  const body = await req.json().catch(() => null);
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid submission" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.assignmentId, assignmentId),
        eq(submissions.studentId, user.id),
      ),
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(submissions)
      .set({
        textContent: parsed.data.textContent ?? existing.textContent,
        linkUrl: parsed.data.linkUrl || existing.linkUrl,
        status: "turned_in",
        submittedAt: new Date(),
      })
      .where(eq(submissions.id, existing.id))
      .returning();
    return NextResponse.json({ submission: updated });
  }

  const [created] = await db
    .insert(submissions)
    .values({
      assignmentId,
      studentId: user.id,
      textContent: parsed.data.textContent ?? null,
      linkUrl: parsed.data.linkUrl || null,
      status: "turned_in",
      submittedAt: new Date(),
    })
    .returning();

  return NextResponse.json({ submission: created }, { status: 201 });
}
