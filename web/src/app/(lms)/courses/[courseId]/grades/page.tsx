import { eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courseEnrollments, submissions, users } from "@/db/schema";

export default async function CourseGradesPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;

  const [courseAssignments, students, allSubs] = await Promise.all([
    db.select().from(assignments).where(eq(assignments.courseId, courseId)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        studentRollNo: users.studentRollNo,
      })
      .from(courseEnrollments)
      .innerJoin(users, eq(courseEnrollments.userId, users.id))
      .where(eq(courseEnrollments.courseId, courseId)),
    db
      .select({
        assignmentId: submissions.assignmentId,
        studentId: submissions.studentId,
        score: submissions.score,
        status: submissions.status,
      })
      .from(submissions)
      .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
      .where(eq(assignments.courseId, courseId)),
  ]);

  const subMap = new Map<string, { score: number | null; status: string }>();
  for (const s of allSubs) {
    subMap.set(`${s.studentId}:${s.assignmentId}`, {
      score: s.score,
      status: s.status,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">Gradebook Matrix</h2>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Roll No</th>
              {courseAssignments.map((a) => (
                <th key={a.id} className="px-4 py-3">
                  {a.title} ({a.maxPoints})
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {students.map((st) => (
              <tr key={st.id}>
                <td className="px-4 py-3 font-medium text-ink">{st.fullName}</td>
                <td className="px-4 py-3 font-mono text-xs text-muted">
                  {st.studentRollNo ?? "—"}
                </td>
                {courseAssignments.map((a) => {
                  const sub = subMap.get(`${st.id}:${a.id}`);
                  return (
                    <td key={a.id} className="px-4 py-3 text-xs">
                      {sub?.score != null ? (
                        <span className="font-semibold text-ink">
                          {sub.score} / {a.maxPoints}
                        </span>
                      ) : (
                        <span className="text-muted">{sub?.status ?? "—"}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
