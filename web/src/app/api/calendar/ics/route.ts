import { NextResponse } from "next/server";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courseEnrollments, courses } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";

function formatIcsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let upcoming: Array<{
    id: string;
    title: string;
    dueAt: Date | null;
    courseCode: string;
  }> = [];

  if (isAdminRole(user.role)) {
    upcoming = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        dueAt: assignments.dueAt,
        courseCode: courses.code,
      })
      .from(assignments)
      .innerJoin(courses, eq(assignments.courseId, courses.id))
      .where(isNotNull(assignments.dueAt));
  } else {
    const enrolled = await db
      .select({ courseId: courseEnrollments.courseId })
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.userId, user.id),
          eq(courseEnrollments.status, "active"),
        ),
      );
    const courseIds = enrolled.map((e) => e.courseId);
    if (courseIds.length > 0) {
      upcoming = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueAt: assignments.dueAt,
          courseCode: courses.code,
        })
        .from(assignments)
        .innerJoin(courses, eq(assignments.courseId, courses.id))
        .where(and(inArray(assignments.courseId, courseIds), isNotNull(assignments.dueAt)));
    }
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DAU LMS//Calendar//EN",
    "CALSCALE:GREGORIAN",
  ];

  for (const item of upcoming) {
    if (!item.dueAt) continue;
    const dt = formatIcsDate(item.dueAt);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}@dau-lms`,
      `DTSTAMP:${dt}`,
      `DTSTART:${dt}`,
      `DTEND:${dt}`,
      `SUMMARY:[${item.courseCode}] ${item.title}`,
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="dau-lms-calendar.ics"',
    },
  });
}
