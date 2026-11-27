import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  attendanceRecords,
  attendanceSessions,
  courseEnrollments,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";

const attendancePostSchema = z.union([
  z.object({
    action: z.literal("create_session"),
    title: z.string().trim().min(1).max(120),
    mode: z.enum(["in_person", "live_e2ee"]).default("in_person"),
  }),
  z.object({
    action: z.literal("mark"),
    sessionId: z.string().uuid(),
    records: z
      .array(
        z.object({
          studentId: z.string().uuid(),
          status: z.enum(["present", "late", "absent", "excused"]),
        }),
      )
      .min(1),
  }),
]);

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

  const sessions = await db
    .select()
    .from(attendanceSessions)
    .where(eq(attendanceSessions.courseId, courseId))
    .orderBy(desc(attendanceSessions.startedAt));

  if (sessions.length === 0) {
    return NextResponse.json({ sessions: [], records: [], students: [] });
  }

  const sessionIds = sessions.map((s) => s.id);

  if (!access.canManage) {
    const ownRecords = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          inArray(attendanceRecords.sessionId, sessionIds),
          eq(attendanceRecords.studentId, user.id),
        ),
      );
    return NextResponse.json({ sessions, records: ownRecords, students: [] });
  }

  const [students, records] = await Promise.all([
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        studentRollNo: users.studentRollNo,
      })
      .from(courseEnrollments)
      .innerJoin(users, eq(courseEnrollments.userId, users.id))
      .where(
        and(
          eq(courseEnrollments.courseId, courseId),
          eq(courseEnrollments.courseRole, "student"),
          eq(courseEnrollments.status, "active"),
        ),
      )
      .orderBy(asc(users.fullName)),
    db
      .select()
      .from(attendanceRecords)
      .where(inArray(attendanceRecords.sessionId, sessionIds)),
  ]);

  return NextResponse.json({ sessions, records, students });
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
  const parsed = attendancePostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid attendance request" },
      { status: 400 },
    );
  }

  if (parsed.data.action === "create_session") {
    const [created] = await db
      .insert(attendanceSessions)
      .values({
        courseId,
        title: parsed.data.title,
        mode: parsed.data.mode,
      })
      .returning();
    return NextResponse.json({ session: created }, { status: 201 });
  }

  const { sessionId, records } = parsed.data;
  const [session] = await db
    .select()
    .from(attendanceSessions)
    .where(and(eq(attendanceSessions.id, sessionId), eq(attendanceSessions.courseId, courseId)))
    .limit(1);

  if (!session) {
    return NextResponse.json({ error: "Attendance session not found" }, { status: 404 });
  }

  for (const r of records) {
    const [existing] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, sessionId),
          eq(attendanceRecords.studentId, r.studentId),
        ),
      )
      .limit(1);

    if (existing) {
      await db
        .update(attendanceRecords)
        .set({ status: r.status })
        .where(eq(attendanceRecords.id, existing.id));
    } else {
      await db.insert(attendanceRecords).values({
        sessionId,
        studentId: r.studentId,
        status: r.status,
      });
    }
  }

  return NextResponse.json({ updated: records.length });
}
