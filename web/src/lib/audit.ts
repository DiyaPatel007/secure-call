import "server-only";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";

// Records a security-relevant event for the Security & Audit Logs page (/admin/security).
// Never throws: a failed audit write must not break the action that was being logged.
export async function logAudit(event: {
  actorId?: string | null;
  action: string; //      e.g. "auth.login", "user.create", "course.delete"
  targetType: string; //  e.g. "user", "course", "branding"
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  req?: Request;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: event.actorId ?? null,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId ?? null,
      metadata: event.metadata ?? {},
      ipAddress: event.req ? clientIp(event.req) : null,
    });
  } catch (err) {
    console.error("Audit log write failed:", err);
  }
}

// Behind Caddy the real client address is the first entry of X-Forwarded-For.
function clientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip");
}
