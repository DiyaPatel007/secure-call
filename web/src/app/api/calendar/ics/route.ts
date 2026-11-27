import { NextResponse } from "next/server";
import { eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courses } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";

function formatIcsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const upcoming = await db
    .select({
      id: assignments.id,
      title: assignments.title,
      dueAt: assignments.dueAt,
      courseCode: courses.code,
    })
    .from(assignments)
    .innerJoin(courses, eq(assignments.courseId, courses.id))
    .where(isNotNull(assignments.dueAt));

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
