import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  courseEnrollments,
  notifications,
  postComments,
  streamPosts,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";

const createPostSchema = z.object({
  kind: z.enum(["announcement", "discussion"]).default("announcement"),
  title: z.string().trim().max(200).optional().nullable(),
  bodyMd: z.string().trim().min(1).max(8000),
  pinned: z.boolean().default(false),
  allowComments: z.boolean().default(true),
});

const patchPostSchema = z.object({
  postId: z.string().uuid(),
  pinned: z.boolean().optional(),
  bodyMd: z.string().trim().min(1).max(8000).optional(),
  title: z.string().trim().max(200).optional().nullable(),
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

  const posts = await db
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
    .limit(100);

  if (posts.length === 0) {
    return NextResponse.json({ posts: [] });
  }

  const postIds = posts.map((p) => p.id);
  const comments = await db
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
    .orderBy(asc(postComments.createdAt));

  const commentsByPost = new Map<string, typeof comments>();
  for (const c of comments) {
    const arr = commentsByPost.get(c.postId) ?? [];
    arr.push(c);
    commentsByPost.set(c.postId, arr);
  }

  return NextResponse.json({
    posts: posts.map((p) => ({
      ...p,
      comments: commentsByPost.get(p.id) ?? [],
    })),
  });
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
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = createPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid post" },
      { status: 400 },
    );
  }

  // Only instructors/admins can create official announcements or pin posts
  const kind = access.canManage ? parsed.data.kind : "discussion";
  const pinned = access.canManage ? parsed.data.pinned : false;

  const [created] = await db
    .insert(streamPosts)
    .values({
      courseId,
      authorId: user.id,
      kind,
      title: parsed.data.title || null,
      bodyMd: parsed.data.bodyMd,
      pinned,
      allowComments: parsed.data.allowComments,
    })
    .returning();

  if (kind === "announcement") {
    const enrolled = await db
      .select({ userId: courseEnrollments.userId })
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.courseId, courseId),
          eq(courseEnrollments.status, "active"),
        ),
      );
    for (const member of enrolled) {
      if (member.userId === user.id) continue;
      await db.insert(notifications).values({
        userId: member.userId,
        courseId,
        type: "stream_announcement",
        title: `${access.course.code}: ${parsed.data.title || "New announcement"}`,
        body: parsed.data.bodyMd.slice(0, 140),
        href: `/courses/${courseId}`,
      });
    }
  }

  return NextResponse.json({ post: created }, { status: 201 });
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
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = patchPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  }

  const updates: Partial<typeof streamPosts.$inferInsert> = {};
  if (parsed.data.pinned !== undefined) updates.pinned = parsed.data.pinned;
  if (parsed.data.bodyMd !== undefined) updates.bodyMd = parsed.data.bodyMd;
  if (parsed.data.title !== undefined) updates.title = parsed.data.title || null;

  const [updated] = await db
    .update(streamPosts)
    .set(updates)
    .where(and(eq(streamPosts.id, parsed.data.postId), eq(streamPosts.courseId, courseId)))
    .returning();

  return NextResponse.json({ post: updated });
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
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const postId = searchParams.get("postId");
  if (!postId) return NextResponse.json({ error: "Missing postId" }, { status: 400 });

  const [post] = await db
    .select()
    .from(streamPosts)
    .where(and(eq(streamPosts.id, postId), eq(streamPosts.courseId, courseId)))
    .limit(1);

  if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
  if (!access.canManage && post.authorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.delete(streamPosts).where(eq(streamPosts.id, postId));
  return NextResponse.json({ deleted: true });
}
