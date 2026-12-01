import { desc } from "drizzle-orm";
import { db } from "@/db";
import { academicTerms, cohorts, departments, programs } from "@/db/schema";

export default async function AdminAcademicsPage() {
  const [deptList, progList, termList, cohortList] = await Promise.all([
    db.select().from(departments).orderBy(departments.code),
    db.select().from(programs).orderBy(programs.code),
    db.select().from(academicTerms).orderBy(desc(academicTerms.startDate)),
    db.select().from(cohorts).orderBy(cohorts.name),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="erp-title text-2xl font-bold text-ink">Academics</h1>
        <p className="mt-1 text-sm text-muted">
          Manage Departments, Programs, Academic Terms, and Student Cohorts.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-base font-semibold text-ink">Departments ({deptList.length})</h2>
          <ul className="space-y-2 text-sm">
            {deptList.map((d) => (
              <li key={d.id} className="flex items-center justify-between rounded-lg bg-tile px-3 py-2">
                <span className="font-medium text-ink">{d.name}</span>
                <span className="font-mono text-xs text-muted">{d.code}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-base font-semibold text-ink">Programs ({progList.length})</h2>
          <ul className="space-y-2 text-sm">
            {progList.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg bg-tile px-3 py-2">
                <span className="font-medium text-ink">{p.name}</span>
                <span className="font-mono text-xs text-muted">{p.code}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-base font-semibold text-ink">Academic Terms ({termList.length})</h2>
          <ul className="space-y-2 text-sm">
            {termList.map((t) => (
              <li key={t.id} className="flex items-center justify-between rounded-lg bg-tile px-3 py-2">
                <span className="font-medium text-ink">{t.name}</span>
                <div className="flex items-center gap-2">
                  {t.isCurrent && (
                    <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
                      Current
                    </span>
                  )}
                  <span className="font-mono text-xs text-muted">{t.code}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-base font-semibold text-ink">Cohorts ({cohortList.length})</h2>
          {cohortList.length === 0 ? (
            <p className="text-sm text-muted">No cohorts created yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {cohortList.map((c) => (
                <li key={c.id} className="flex items-center justify-between rounded-lg bg-tile px-3 py-2">
                  <span className="font-medium text-ink">{c.name}</span>
                  <span className="font-mono text-xs text-muted">{c.graduationYear ?? "—"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
