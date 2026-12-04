// GET    /api/files/:fileId[?download=1]   open or download an uploaded file
// DELETE /api/files/:fileId                remove it
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { courseFiles, submissions } from "@/db/schema";
import { getCurrentUser, type SessionUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { storage } from "@/lib/storage";
import { isInline } from "@/lib/files";

async function load(fileId: string, user: SessionUser) {
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return null;
  const [file] = await db.select().from(courseFiles).where(eq(courseFiles.id, fileId)).limit(1);
  if (!file) return null;
  const access = await getCourseAccess(file.courseId, user);
  if (!access?.canAccess) return null;
  // Submission files: only the student who uploaded them and the course's teachers.
  if (file.purpose === "submission" && !access.canManage && file.uploadedBy !== user.id) return null;
  return { file, access };
}

export async function GET(req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const { fileId } = await params;
  const found = await load(fileId, user);
  if (!found || found.file.storageKey === "pending") return new Response("Not found", { status: 404 });
  const { file } = found;

  const object = await storage().get(file.storageKey);
  if (!object) return new Response("File missing", { status: 404 });

  const download = new URL(req.url).searchParams.get("download") === "1" || !isInline(file.contentType);
  const asciiName = file.fileName.replace(/[^\x20-\x7e]+/g, "_").replace(/"/g, "");
  return new Response(Readable.toWeb(object.body) as ReadableStream, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(object.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Even an inline PDF or image cannot run scripts in our site's origin.
      "Content-Security-Policy": "sandbox",
    },
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { fileId } = await params;
  const found = await load(fileId, user);
  if (!found) return NextResponse.json({ error: "File not found" }, { status: 404 });
  const { file, access } = found;

  if (file.purpose === "submission") {
    if (file.uploadedBy !== user.id && !access.canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (file.uploadedBy === user.id && file.assignmentId) {
      const [sub] = await db
        .select({ status: submissions.status })
        .from(submissions)
        .where(and(eq(submissions.assignmentId, file.assignmentId), eq(submissions.studentId, user.id)))
        .limit(1);
      if (sub?.status === "returned") {
        return NextResponse.json({ error: "This work has already been graded." }, { status: 409 });
      }
    }
  } else if (!access.canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.delete(courseFiles).where(eq(courseFiles.id, file.id));
  if (file.storageKey !== "pending") await storage().delete(file.storageKey).catch(() => {});
  return NextResponse.json({ deleted: true });
}
