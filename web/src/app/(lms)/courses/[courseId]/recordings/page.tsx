import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { RecordingsList } from "@/components/recordings/RecordingsList";

export const instant = false;

export default async function CourseRecordingsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-ink">Class recordings</h2>
        <p className="text-sm text-muted">
          Live classes your teacher recorded. Only people enrolled in this course can watch them.
        </p>
      </div>
      <RecordingsList courseId={courseId} />
    </div>
  );
}
