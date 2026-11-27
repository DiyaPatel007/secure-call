import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  courseLiveSessions,
  postComments,
  streamPosts,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { CourseStreamClient } from "@/components/lms/CourseStreamClient";

export const instant = false;

export default async function CourseStreamPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  const [posts, upcoming, liveRows] = await Promise.all([
    db
      .select({
        id: streamPosts.id,
        kind: streamPosts.kind,
        title: streamPosts.title,
        bodyMd: streamPosts.bodyMd,
        pinned: streamPosts.pinned,
        allowComments: streamPosts.allowComments,
        publishedAt: streamPosts.publishedAt,
        authorId: users.id,
        authorName: users.fullName,
        authorRole: users.role,
      })
      .from(streamPosts)
      .innerJoin(users, eq(streamPosts.authorId, users.id))
      .where(eq(streamPosts.courseId, courseId))
      .orderBy(desc(streamPosts.pinned), desc(streamPosts.publishedAt))
      .limit(50),
    db
      .select({
        id: assignments.id,
        title: assignments.title,
        dueAt: assignments.dueAt,
        maxPoints: assignments.maxPoints,
      })
      .from(assignments)
      .where(eq(assignments.courseId, courseId))
      .orderBy(asc(assignments.dueAt), desc(assignments.createdAt))
      .limit(4),
    db
      .select()
      .from(courseLiveSessions)
      .where(
        and(
          eq(courseLiveSessions.courseId, courseId),
          eq(courseLiveSessions.status, "live"),
        ),
      )
      .orderBy(desc(courseLiveSessions.createdAt))
      .limit(1),
  ]);

  const postIds = posts.map((p) => p.id);
  const comments =
    postIds.length > 0
      ? await db
          .select({
            id: postComments.id,
            postId: postComments.postId,
            bodyMd: postComments.bodyMd,
            createdAt: postComments.createdAt,
            authorId: users.id,
            authorName: users.fullName,
            authorRole: users.role,
          })
          .from(postComments)
          .innerJoin(users, eq(postComments.authorId, users.id))
          .where(inArray(postComments.postId, postIds))
          .orderBy(asc(postComments.createdAt))
      : [];

  const commentsByPost = new Map<
    string,
    Array<{
      id: string;
      bodyMd: string;
      createdAt: string;
      authorId: string;
      authorName: string;
      authorRole: string;
    }>
  >();

  for (const c of comments) {
    const arr = commentsByPost.get(c.postId) ?? [];
    arr.push({
      id: c.id,
      bodyMd: c.bodyMd,
      createdAt: c.createdAt.toISOString(),
      authorId: c.authorId,
      authorName: c.authorName,
      authorRole: c.authorRole,
    });
    commentsByPost.set(c.postId, arr);
  }

  const initialPosts = posts.map((p) => ({
    ...p,
    publishedAt: p.publishedAt.toISOString(),
    comments: commentsByPost.get(p.id) ?? [],
  }));

  const activeLive = liveRows[0]
    ? {
        id: liveRows[0].id,
        roomCode: liveRows[0].roomCode,
        title: liveRows[0].title,
        status: liveRows[0].status,
        createdAt: liveRows[0].createdAt.toISOString(),
      }
    : null;

  return (
    <CourseStreamClient
      courseId={courseId}
      courseCode={access.course.code}
      joinCode={access.course.joinCode}
      canManage={access.canManage}
      currentUserId={user.id}
      initialPosts={initialPosts}
      upcomingAssignments={upcoming.map((a) => ({
        ...a,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
      }))}
      activeLiveSession={activeLive}
    />
  );
}
