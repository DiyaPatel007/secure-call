import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { academicTerms, cohorts, departments, programs } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

const actionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("department"),
    code: z.string().trim().min(2).max(20),
    name: z.string().trim().min(2).max(120),
  }),
  z.object({
    kind: z.literal("term"),
    code: z.string().trim().min(2).max(30),
    name: z.string().trim().min(2).max(80),
    startDate: z.string(),
    endDate: z.string(),
    isCurrent: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal("cohort"),
    programId: z.string().uuid(),
    termId: z.string().uuid().optional().nullable(),
    name: z.string().trim().min(2).max(80),
    graduationYear: z.number().int().optional().nullable(),
  }),
]);

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [deptList, progList, termList, cohortList] = await Promise.all([
    db.select().from(departments).orderBy(departments.code),
    db.select().from(programs).orderBy(programs.code),
    db.select().from(academicTerms).orderBy(desc(academicTerms.startDate)),
    db.select().from(cohorts).orderBy(cohorts.name),
  ]);

  return NextResponse.json({
    departments: deptList,
    programs: progList,
    terms: termList,
    cohorts: cohortList,
  });
}

export async function POST(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  if (data.kind === "department") {
    const [created] = await db
      .insert(departments)
      .values({ code: data.code.toUpperCase(), name: data.name })
      .returning();
    await logAudit({ actorId: actor.id, action: `academics.create_${data.kind}`, targetType: data.kind, req });
    return NextResponse.json({ created }, { status: 201 });
  }

  if (data.kind === "term") {
    const [created] = await db
      .insert(academicTerms)
      .values({
        code: data.code.toUpperCase(),
        name: data.name,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        isCurrent: data.isCurrent,
      })
      .returning();
    await logAudit({ actorId: actor.id, action: `academics.create_${data.kind}`, targetType: data.kind, req });
    return NextResponse.json({ created }, { status: 201 });
  }

  const [created] = await db
    .insert(cohorts)
    .values({
      programId: data.programId,
      termId: data.termId ?? null,
      name: data.name,
      graduationYear: data.graduationYear ?? null,
    })
    .returning();
  await logAudit({ actorId: actor.id, action: `academics.create_${data.kind}`, targetType: data.kind, req });
  return NextResponse.json({ created }, { status: 201 });
}
