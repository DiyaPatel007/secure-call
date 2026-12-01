// DELETE /api/recordings/:id  -> removes the recording and its files
// (the recorder, the course's teachers, or an admin)
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";
import { canDeleteRecording } from "@/lib/recordings/access";
import { deleteRecording } from "@/lib/recordings/process";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const [rec] = await db.select().from(recordings).where(eq(recordings.id, id)).limit(1);
  if (!rec) return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  if (!(await canDeleteRecording(user, rec))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (rec.status === "recording") {
    return NextResponse.json({ error: "Stop the recording before deleting it." }, { status: 409 });
  }

  await deleteRecording(id);
  await logAudit({ actorId: user.id, action: "recording.delete", targetType: "recording", targetId: id, metadata: { title: rec.title }, req });
  return NextResponse.json({ deleted: true });
}
