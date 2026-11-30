import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { postComments, streamPosts } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { containsMeetingKey, meetingKeyRejected } from "@/lib/meeting-key-guard";

const commentSchema = z.object({
  bodyMd: z.string().trim().min(1).max(2000),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string; postId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId, postId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [post] = await db
    .select()
    .from(streamPosts)
    .where(and(eq(streamPosts.id, postId), eq(streamPosts.courseId, courseId)))
    .limit(1);

  if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
  if (!post.allowComments && !access.canManage) {
    return NextResponse.json({ error: "Comments are disabled on this post" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (containsMeetingKey(body)) return meetingKeyRejected();
  const parsed = commentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  const [created] = await db
    .insert(postComments)
    .values({
      postId,
      authorId: user.id,
      bodyMd: parsed.data.bodyMd,
    })
    .returning();

  return NextResponse.json(
    {
      comment: {
        ...created,
        authorName: user.fullName,
        authorRole: user.role,
      },
    },
    { status: 201 },
  );
}
