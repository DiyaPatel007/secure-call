import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { streamPosts, users } from "@/db/schema";

export default async function CourseStreamPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const posts = await db
    .select({
      id: streamPosts.id,
      kind: streamPosts.kind,
      title: streamPosts.title,
      bodyMd: streamPosts.bodyMd,
      publishedAt: streamPosts.publishedAt,
      authorName: users.fullName,
    })
    .from(streamPosts)
    .innerJoin(users, eq(streamPosts.authorId, users.id))
    .where(eq(streamPosts.courseId, courseId))
    .orderBy(desc(streamPosts.publishedAt))
    .limit(50);

  return (
    <div className="space-y-4">
      {posts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
          No announcements or discussions in this course stream yet.
        </div>
      ) : (
        posts.map((p) => (
          <article key={p.id} className="rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between text-xs text-muted">
              <span className="font-semibold text-ink">{p.authorName}</span>
              <span>{new Date(p.publishedAt).toLocaleString()}</span>
            </div>
            {p.title && <h3 className="mt-2 text-base font-semibold text-ink">{p.title}</h3>}
            <p className="mt-1 whitespace-pre-wrap text-sm text-ink/90">{p.bodyMd}</p>
          </article>
        ))
      )}
    </div>
  );
}
