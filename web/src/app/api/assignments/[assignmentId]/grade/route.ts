import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { submissions } from "@/db/schema";
import { getCurrentUser, isFacultyOrAdmin } from "@/lib/auth/session";

const gradeSchema = z.object({
  submissionId: z.string().uuid(),
  score: z.number().int().min(0),
  feedbackMd: z.string().optional(),
  returnToStudent: z.boolean().default(true),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !isFacultyOrAdmin(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = gradeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid grade payload" }, { status: 400 });
  }

  const [updated] = await db
    .update(submissions)
    .set({
      score: parsed.data.score,
      feedbackMd: parsed.data.feedbackMd ?? null,
      gradedBy: user.id,
      gradedAt: new Date(),
      status: parsed.data.returnToStudent ? "returned" : "turned_in",
      returnedAt: parsed.data.returnToStudent ? new Date() : null,
    })
    .where(eq(submissions.id, parsed.data.submissionId))
    .returning();

  return NextResponse.json({ submission: updated });
}
