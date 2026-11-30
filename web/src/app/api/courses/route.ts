import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  academicTerms,
  courseEnrollments,
  courses,
  departments,
  notifications,
  users,
} from "@/db/schema";
import { getCurrentUser, isAdminRole, isFacultyOrAdmin } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

const createCourseSchema = z.object({
  code: z.string().trim().min(2).max(20),
  title: z.string().trim().min(2).max(120),
  section: z.string().trim().max(40).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  bannerColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  termId: z.string().uuid().optional().nullable(),
  instructorIds: z.array(z.string().uuid()).optional(),
  studentIds: z.array(z.string().uuid()).optional(),
});

function generateJoinCode(): string {
  return crypto.randomBytes(4).toString("hex").slice(0, 7).toUpperCase();
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const scope = searchParams.get("scope"); // "mine" | "all"
  const includeArchived = searchParams.get("archived") === "true";
  const isAdmin = isAdminRole(user.role);

  const courseRows =
    isAdmin && scope !== "mine"
      ? await db
          .select({
            id: courses.id,
            code: courses.code,
            title: courses.title,
            section: courses.section,
            description: courses.description,
            joinCode: courses.joinCode,
            bannerColor: courses.bannerColor,
            isArchived: courses.isArchived,
            isPublished: courses.isPublished,
            departmentId: courses.departmentId,
            termId: courses.termId,
            createdAt: courses.createdAt,
            departmentCode: departments.code,
            termName: academicTerms.name,
          })
          .from(courses)
          .leftJoin(departments, eq(courses.departmentId, departments.id))
          .leftJoin(academicTerms, eq(courses.termId, academicTerms.id))
          .where(includeArchived ? undefined : eq(courses.isArchived, false))
          .orderBy(desc(courses.createdAt))
          .limit(200)
      : await db
          .select({
            id: courses.id,
            code: courses.code,
            title: courses.title,
            section: courses.section,
            description: courses.description,
            joinCode: courses.joinCode,
            bannerColor: courses.bannerColor,
            isArchived: courses.isArchived,
            isPublished: courses.isPublished,
            departmentId: courses.departmentId,
            termId: courses.termId,
            createdAt: courses.createdAt,
            courseRole: courseEnrollments.courseRole,
            departmentCode: departments.code,
            termName: academicTerms.name,
          })
          .from(courseEnrollments)
          .innerJoin(courses, eq(courseEnrollments.courseId, courses.id))
          .leftJoin(departments, eq(courses.departmentId, departments.id))
          .leftJoin(academicTerms, eq(courses.termId, academicTerms.id))
          .where(
            and(
              eq(courseEnrollments.userId, user.id),
              eq(courseEnrollments.status, "active"),
              includeArchived ? undefined : eq(courses.isArchived, false),
            ),
          )
          .orderBy(desc(courses.createdAt));

  if (courseRows.length === 0) {
    return NextResponse.json({ courses: [] });
  }

  const courseIds = courseRows.map((c) => c.id);
  const enrollmentRows = await db
    .select({
      courseId: courseEnrollments.courseId,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      courseRole: courseEnrollments.courseRole,
    })
    .from(courseEnrollments)
    .innerJoin(users, eq(courseEnrollments.userId, users.id))
    .where(
      and(
        inArray(courseEnrollments.courseId, courseIds),
        eq(courseEnrollments.status, "active"),
      ),
    );

  const metaByCourse = new Map<
    string,
    {
      instructors: Array<{ id: string; fullName: string; email: string; courseRole: string }>;
      studentCount: number;
    }
  >();

  for (const row of enrollmentRows) {
    const entry = metaByCourse.get(row.courseId) ?? { instructors: [], studentCount: 0 };
    if (
      row.courseRole === "instructor" ||
      row.courseRole === "co_instructor" ||
      row.courseRole === "ta"
    ) {
      entry.instructors.push({
        id: row.userId,
        fullName: row.fullName,
        email: row.email,
        courseRole: row.courseRole,
      });
    } else if (row.courseRole === "student") {
      entry.studentCount++;
    }
    metaByCourse.set(row.courseId, entry);
  }

  const enriched = courseRows.map((c) => {
    const meta = metaByCourse.get(c.id) ?? { instructors: [], studentCount: 0 };
    return {
      ...c,
      instructors: meta.instructors,
      studentCount: meta.studentCount,
    };
  });

  return NextResponse.json({ courses: enriched });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !isFacultyOrAdmin(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid course data" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const isAdmin = isAdminRole(user.role);

  const [created] = await db
    .insert(courses)
    .values({
      code: data.code.toUpperCase(),
      title: data.title,
      section: data.section || null,
      description: data.description || null,
      bannerColor: data.bannerColor || "#d97724",
      departmentId: data.departmentId || null,
      termId: data.termId || null,
      joinCode: generateJoinCode(),
      createdBy: user.id,
    })
    .returning();

  const enrolledSet = new Set<string>();

  if (isAdmin && data.instructorIds && data.instructorIds.length > 0) {
    const validInstructors = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, data.instructorIds));

    for (const inst of validInstructors) {
      if (enrolledSet.has(inst.id)) continue;
      enrolledSet.add(inst.id);
      await db.insert(courseEnrollments).values({
        courseId: created.id,
        userId: inst.id,
        courseRole: "instructor",
        status: "active",
      });
      if (inst.id !== user.id) {
        await db.insert(notifications).values({
          userId: inst.id,
          courseId: created.id,
          type: "course_assigned",
          title: `Assigned as Instructor: ${created.code} ${created.title}`,
          body: `You have been assigned to teach ${created.title}.`,
          href: `/courses/${created.id}`,
        });
      }
    }
  } else if (!isAdmin || !data.instructorIds || data.instructorIds.length === 0) {
    // Faculty creators are always enrolled as instructor; admins without explicit instructors
    // can also leave it unassigned or enroll themselves only if they are faculty.
    if (!isAdmin) {
      enrolledSet.add(user.id);
      await db.insert(courseEnrollments).values({
        courseId: created.id,
        userId: user.id,
        courseRole: "instructor",
        status: "active",
      });
    }
  }

  if (isAdmin && data.studentIds && data.studentIds.length > 0) {
    const validStudents = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, data.studentIds));

    for (const st of validStudents) {
      if (enrolledSet.has(st.id)) continue;
      enrolledSet.add(st.id);
      await db.insert(courseEnrollments).values({
        courseId: created.id,
        userId: st.id,
        courseRole: "student",
        status: "active",
      });
      await db.insert(notifications).values({
        userId: st.id,
        courseId: created.id,
        type: "course_enrolled",
        title: `Enrolled in ${created.code}: ${created.title}`,
        body: `An administrator enrolled you in ${created.title}.`,
        href: `/courses/${created.id}`,
      });
    }
  }

  await logAudit({ actorId: user.id, action: "course.create", targetType: "course", targetId: created.id, metadata: { title: created.title }, req });
  return NextResponse.json({ course: created }, { status: 201 });
}
