import { eq } from "drizzle-orm";
import { db } from "@/db";
import { courseEnrollments, users } from "@/db/schema";

export default async function CoursePeoplePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const roster = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      studentRollNo: users.studentRollNo,
      courseRole: courseEnrollments.courseRole,
    })
    .from(courseEnrollments)
    .innerJoin(users, eq(courseEnrollments.userId, users.id))
    .where(eq(courseEnrollments.courseId, courseId));

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
          <tr>
            <th className="px-4 py-3">Name</th>
            <th className="px-4 py-3">Email</th>
            <th className="px-4 py-3">Roll No</th>
            <th className="px-4 py-3">Course Role</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {roster.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3 font-medium text-ink">{r.fullName}</td>
              <td className="px-4 py-3 text-muted">{r.email}</td>
              <td className="px-4 py-3 font-mono text-xs text-muted">{r.studentRollNo ?? "—"}</td>
              <td className="px-4 py-3">
                <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
                  {r.courseRole}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
