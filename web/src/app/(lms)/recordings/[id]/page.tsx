import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft, Download } from "lucide-react";
import { db } from "@/db";
import { courses, recordings, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewRecording } from "@/lib/recordings/access";
import { AppShell } from "@/components/layout/AppShell";
import { formatDuration, formatSize } from "@/lib/recordings/format";

export const instant = false;

export default async function RecordingPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const { id } = await params;
  if (!user) redirect(`/login?next=/recordings/${id}`);

  const [rec] = await db.select().from(recordings).where(eq(recordings.id, id)).limit(1);
  if (!rec || !(await canViewRecording(user, rec))) redirect("/recordings");

  const [course] = rec.courseId
    ? await db.select({ code: courses.code, title: courses.title }).from(courses).where(eq(courses.id, rec.courseId)).limit(1)
    : [];
  const [author] = rec.createdBy
    ? await db.select({ name: users.fullName }).from(users).where(eq(users.id, rec.createdBy)).limit(1)
    : [];

  return (
    <AppShell user={user}>
      <div className="space-y-4">
        <Link
          href={rec.courseId ? `/courses/${rec.courseId}/recordings` : "/recordings"}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Back to recordings
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="erp-title text-2xl font-bold text-ink">{rec.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {course ? `${course.code}: ${course.title} · ` : ""}
              {rec.startedAt.toLocaleString()} · {formatDuration(rec.durationSeconds)}
              {author ? ` · recorded by ${author.name}` : ""}
            </p>
          </div>
          {rec.status === "ready" && (
            <a
              href={`/api/recordings/${rec.id}/media?download=1`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:border-brand"
            >
              <Download className="h-4 w-4" /> Download ({formatSize(rec.sizeBytes)})
            </a>
          )}
        </div>

        {rec.status === "ready" ? (
          <video
            controls
            preload="metadata"
            src={`/api/recordings/${rec.id}/media`}
            className="aspect-video w-full rounded-2xl bg-black"
          />
        ) : (
          <div className="grid aspect-video w-full place-items-center rounded-2xl border border-line bg-surface text-sm text-muted">
            {rec.status === "failed"
              ? `This recording could not be processed${rec.error ? `: ${rec.error}` : "."}`
              : "This recording is still being processed. Try again in a minute."}
          </div>
        )}
      </div>
    </AppShell>
  );
}
