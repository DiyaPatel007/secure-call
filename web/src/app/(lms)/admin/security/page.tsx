import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";

// Short, readable summary of an event's extra details, e.g. "identifier: x@dau.ac.in".
function describe(metadata: Record<string, unknown> | null): string {
  if (!metadata) return "";
  return Object.entries(metadata)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
    .join(" · ");
}

export default async function AdminSecurityPage() {
  const logs = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      metadata: auditLogs.metadata,
      ipAddress: auditLogs.ipAddress,
      createdAt: auditLogs.createdAt,
      actorName: users.fullName,
      actorEmail: users.email,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorId, users.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Security &amp; Audit Logs</h1>
        <p className="mt-1 text-sm text-muted">
          The last 100 sign-ins, failed sign-ins and administrative changes across the platform.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3">When</th>
              <th className="px-4 py-3">Who</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Details</th>
              <th className="px-4 py-3">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  No audit events recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    {l.actorName ? (
                      <>
                        <span className="block text-ink">{l.actorName}</span>
                        <span className="block text-xs text-muted">{l.actorEmail}</span>
                      </>
                    ) : (
                      <span className="text-muted">Unknown</span>
                    )}
                  </td>
                  <td
                    className={`px-4 py-3 font-mono text-xs ${
                      l.action.endsWith("_failed") ? "text-red-400 light:text-red-600" : "text-ink"
                    }`}
                  >
                    {l.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {l.targetType}
                    {describe(l.metadata) && <span className="block">{describe(l.metadata)}</span>}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">{l.ipAddress ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
