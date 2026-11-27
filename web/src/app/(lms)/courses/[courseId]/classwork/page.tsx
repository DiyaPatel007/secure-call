import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { courseMaterials, courseTopics } from "@/db/schema";

export default async function CourseClassworkPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const [topics, materials] = await Promise.all([
    db
      .select()
      .from(courseTopics)
      .where(eq(courseTopics.courseId, courseId))
      .orderBy(asc(courseTopics.position)),
    db.select().from(courseMaterials).where(eq(courseMaterials.courseId, courseId)),
  ]);

  return (
    <div className="space-y-6">
      {topics.length === 0 && materials.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
          No topics or classwork materials published yet.
        </div>
      ) : (
        topics.map((t) => (
          <section key={t.id} className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-base font-semibold text-ink">{t.title}</h2>
            {t.description && <p className="mt-1 text-xs text-muted">{t.description}</p>}
            <div className="mt-3 space-y-2">
              {materials
                .filter((m) => m.topicId === t.id)
                .map((m) => (
                  <div key={m.id} className="rounded-lg bg-tile px-3 py-2 text-sm text-ink">
                    {m.title}
                  </div>
                ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
