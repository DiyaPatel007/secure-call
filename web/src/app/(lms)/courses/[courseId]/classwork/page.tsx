import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  courseMaterials,
  courseTopics,
  submissions,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { CourseClassworkClient } from "@/components/lms/CourseClassworkClient";

export const instant = false;

export default async function CourseClassworkPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  const [topics, materials, assignmentRows] = await Promise.all([
    db
      .select()
      .from(courseTopics)
      .where(eq(courseTopics.courseId, courseId))
      .orderBy(asc(courseTopics.position), asc(courseTopics.createdAt)),
    db
      .select()
      .from(courseMaterials)
      .where(eq(courseMaterials.courseId, courseId))
      .orderBy(desc(courseMaterials.createdAt)),
    db
      .select()
      .from(assignments)
      .where(eq(assignments.courseId, courseId))
      .orderBy(desc(assignments.createdAt)),
  ]);

  const assignmentIds = assignmentRows.map((a) => a.id);
  const allSubs =
    assignmentIds.length > 0
      ? access.canManage
        ? await db
            .select()
            .from(submissions)
            .where(inArray(submissions.assignmentId, assignmentIds))
        : await db
            .select()
            .from(submissions)
            .where(
              and(
                inArray(submissions.assignmentId, assignmentIds),
                eq(submissions.studentId, user.id),
              ),
            )
      : [];

  const serializedAssignments = assignmentRows.map((a) => {
    const subsForA = allSubs.filter((s) => s.assignmentId === a.id);
    const turnedInCount = subsForA.filter(
      (s) => s.status === "turned_in" || s.status === "late" || s.status === "returned",
    ).length;
    const gradedCount = subsForA.filter((s) => s.score != null).length;
    const own = !access.canManage ? subsForA[0] ?? null : null;

    return {
      id: a.id,
      topicId: a.topicId,
      title: a.title,
      instructionsMd: a.instructionsMd,
      maxPoints: a.maxPoints,
      dueAt: a.dueAt ? a.dueAt.toISOString() : null,
      submissionMode: a.submissionMode,
      turnedInCount,
      gradedCount,
      mySubmission: own
        ? {
            id: own.id,
            status: own.status,
            textContent: own.textContent,
            linkUrl: own.linkUrl,
            score: own.score,
            feedbackMd: own.feedbackMd,
            submittedAt: own.submittedAt ? own.submittedAt.toISOString() : null,
          }
        : null,
    };
  });

  return (
    <CourseClassworkClient
      courseId={courseId}
      canManage={access.canManage}
      topics={topics}
      materials={materials.map((m) => ({
        id: m.id,
        topicId: m.topicId,
        title: m.title,
        descriptionMd: m.descriptionMd,
        externalLinks: m.externalLinks ?? [],
        createdAt: m.createdAt.toISOString(),
      }))}
      assignments={serializedAssignments}
    />
  );
}
