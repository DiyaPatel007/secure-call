import { NextResponse } from "next/server";
import { and, asc, eq, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  cohortMembers,
  courseEnrollments,
  notifications,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { logAudit } from "@/lib/audit";

const courseRoleZ = z.enum(["instructor", "co_instructor", "ta", "student", "auditor"]);

const enrollPayloadSchema = z.union([
  z.object({
    userId: z.string().uuid(),
    courseRole: courseRoleZ.default("student"),
  }),
  z.object({
    email: z.string().trim().email(),
    courseRole: courseRoleZ.default("student"),
  }),
  z.object({
    studentRollNo: z.string().trim().min(1),
    courseRole: courseRoleZ.default("student"),
  }),
  z.object({
    userIds: z.array(z.string().uuid()).min(1),
    courseRole: courseRoleZ.default("student"),
  }),
  z.object({
    identifiers: z.array(z.string().trim().min(1)).min(1),
    courseRole: courseRoleZ.default("student"),
  }),
  z.object({
    cohortId: z.string().uuid(),
    courseRole: courseRoleZ.default("student"),
  }),
  z.object({
    enrollments: z
      .array(
        z.object({
          userId: z.string().uuid().optional(),
          email: z.string().trim().email().optional(),
          studentRollNo: z.string().trim().optional(),
          courseRole: courseRoleZ.default("student"),
        }),
      )
      .min(1),
  }),
]);

const patchSchema = z.object({
  userId: z.string().uuid(),
  courseRole: courseRoleZ.optional(),
  status: z.enum(["active", "dropped", "completed"]).optional(),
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

  const roster = await db
    .select({
      enrollmentId: courseEnrollments.id,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      username: users.username,
      studentRollNo: users.studentRollNo,
      employeeId: users.employeeId,
      userRole: users.role,
      courseRole: courseEnrollments.courseRole,
      status: courseEnrollments.status,
      enrolledAt: courseEnrollments.enrolledAt,
    })
    .from(courseEnrollments)
    .innerJoin(users, eq(courseEnrollments.userId, users.id))
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.status, "active"),
      ),
    )
    .orderBy(asc(users.fullName));

  return NextResponse.json({ roster });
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
  const parsed = enrollPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid enrollment payload" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const targets: Array<{ userId: string; courseRole: z.infer<typeof courseRoleZ>; cohortId?: string }> = [];
  const notFound: string[] = [];

  if ("userId" in data) {
    const [found] = await db.select({ id: users.id }).from(users).where(eq(users.id, data.userId)).limit(1);
    if (!found) notFound.push(data.userId);
    else targets.push({ userId: found.id, courseRole: data.courseRole });
  } else if ("email" in data) {
    const [found] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, data.email.toLowerCase()))
      .limit(1);
    if (!found) notFound.push(data.email);
    else targets.push({ userId: found.id, courseRole: data.courseRole });
  } else if ("studentRollNo" in data) {
    const [found] = await db
      .select({ id: users.id })
      .from(users)
      .where(ilike(users.studentRollNo, data.studentRollNo))
      .limit(1);
    if (!found) notFound.push(data.studentRollNo);
    else targets.push({ userId: found.id, courseRole: data.courseRole });
  } else if ("userIds" in data) {
    const found = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, data.userIds));
    const foundIds = new Set(found.map((u) => u.id));
    for (const id of data.userIds) {
      if (foundIds.has(id)) targets.push({ userId: id, courseRole: data.courseRole });
      else notFound.push(id);
    }
  } else if ("identifiers" in data) {
    for (const raw of data.identifiers) {
      const cleaned = raw.trim();
      const lower = cleaned.toLowerCase();
      const [found] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          or(
            eq(users.email, lower),
            eq(users.username, lower),
            ilike(users.studentRollNo, cleaned),
            ilike(users.employeeId, cleaned),
          ),
        )
        .limit(1);
      if (found) targets.push({ userId: found.id, courseRole: data.courseRole });
      else notFound.push(cleaned);
    }
  } else if ("cohortId" in data) {
    const members = await db
      .select({ userId: cohortMembers.userId })
      .from(cohortMembers)
      .where(eq(cohortMembers.cohortId, data.cohortId));
    for (const m of members) {
      targets.push({ userId: m.userId, courseRole: data.courseRole, cohortId: data.cohortId });
    }
  } else if ("enrollments" in data) {
    for (const item of data.enrollments) {
      let foundId: string | null = null;
      if (item.userId) {
        const [f] = await db.select({ id: users.id }).from(users).where(eq(users.id, item.userId)).limit(1);
        foundId = f?.id ?? null;
      } else if (item.email) {
        const [f] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, item.email.toLowerCase()))
          .limit(1);
        foundId = f?.id ?? null;
      } else if (item.studentRollNo) {
        const [f] = await db
          .select({ id: users.id })
          .from(users)
          .where(ilike(users.studentRollNo, item.studentRollNo))
          .limit(1);
        foundId = f?.id ?? null;
      }
      if (foundId) targets.push({ userId: foundId, courseRole: item.courseRole });
      else notFound.push(item.userId ?? item.email ?? item.studentRollNo ?? "unknown");
    }
  }

  // Only admins or primary instructors can assign instructor/co_instructor roles
  const canAssignInstructors = access.isAdmin || access.courseRole === "instructor";
  const filteredTargets = targets.filter((t) => {
    if ((t.courseRole === "instructor" || t.courseRole === "co_instructor") && !canAssignInstructors) {
      return false;
    }
    return true;
  });

  // Deduplicate by userId (last one wins)
  const deduped = new Map<string, (typeof filteredTargets)[number]>();
  for (const t of filteredTargets) {
    deduped.set(t.userId, t);
  }

  let enrolledCount = 0;
  for (const t of deduped.values()) {
    const [existing] = await db
      .select()
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.courseId, courseId),
          eq(courseEnrollments.userId, t.userId),
        ),
      )
      .limit(1);

    if (existing) {
      await db
        .update(courseEnrollments)
        .set({
          courseRole: t.courseRole,
          status: "active",
          cohortId: t.cohortId ?? existing.cohortId,
        })
        .where(eq(courseEnrollments.id, existing.id));
    } else {
      await db.insert(courseEnrollments).values({
        courseId,
        userId: t.userId,
        courseRole: t.courseRole,
        cohortId: t.cohortId ?? null,
        status: "active",
      });
      if (t.userId !== user.id) {
        await db.insert(notifications).values({
          userId: t.userId,
          courseId,
          type: "course_enrolled",
          title: `Added to ${access.course.code}: ${access.course.title}`,
          body: `You were enrolled as ${t.courseRole}.`,
          href: `/courses/${courseId}`,
        });
      }
    }
    enrolledCount++;
  }

  if (enrolledCount === 0 && notFound.length > 0) {
    return NextResponse.json(
      { error: `No matching users found for: ${notFound.join(", ")}`, notFound },
      { status: 404 },
    );
  }

  await logAudit({ actorId: user.id, action: "enrollment.add", targetType: "course", targetId: courseId, metadata: { enrolled: enrolledCount }, req });
  return NextResponse.json(
    { enrolled: enrolledCount, notFound },
    { status: 201 },
  );
}

export async function PATCH(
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
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid enrollment update" },
      { status: 400 },
    );
  }

  const updates: Partial<typeof courseEnrollments.$inferInsert> = {};
  if (parsed.data.courseRole !== undefined) updates.courseRole = parsed.data.courseRole;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ ok: true });
  }

  const [updated] = await db
    .update(courseEnrollments)
    .set(updates)
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.userId, parsed.data.userId),
      ),
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Enrollment not found" }, { status: 404 });
  }

  await logAudit({ actorId: user.id, action: "enrollment.update", targetType: "course", targetId: courseId, metadata: { userId: parsed.data.userId, ...updates }, req });
  return NextResponse.json({ enrollment: updated });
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
  let targetUserId = searchParams.get("userId");
  if (!targetUserId) {
    const body = await req.json().catch(() => null);
    if (body && typeof body.userId === "string") {
      targetUserId = body.userId;
    }
  }

  if (!targetUserId) {
    return NextResponse.json({ error: "Missing userId" }, { status: 400 });
  }

  await db
    .delete(courseEnrollments)
    .where(
      and(
        eq(courseEnrollments.courseId, courseId),
        eq(courseEnrollments.userId, targetUserId),
      ),
    );

  await logAudit({ actorId: user.id, action: "enrollment.remove", targetType: "course", targetId: courseId, metadata: { userId: targetUserId }, req });
  return NextResponse.json({ removed: true });
}
