// GET  /api/courses/:courseId/files?materialId=… | ?assignmentId=…[&purpose=assignment|submission]
// POST /api/courses/:courseId/files   multipart form: file, purpose, materialId | assignmentId
//
// Teachers attach files to materials and assignments; students attach files to their own
// submission. Students only ever see their own submission files.
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, courseFiles, courseMaterials, submissions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { storage } from "@/lib/storage";
import {
  cleanFileName,
  contentTypeFor,
  fileStorageKey,
  maxUploadBytes,
  type FilePurpose,
} from "@/lib/files";

const PURPOSES: FilePurpose[] = ["material", "assignment", "submission"];

export async function GET(req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(req.url);
  const materialId = url.searchParams.get("materialId");
  const assignmentId = url.searchParams.get("assignmentId");
  const purpose = (url.searchParams.get("purpose") ?? (materialId ? "material" : "assignment")) as FilePurpose;
  if (!PURPOSES.includes(purpose) || (!materialId && !assignmentId)) {
    return NextResponse.json({ error: "Say which material or assignment" }, { status: 400 });
  }

  const conditions = [eq(courseFiles.courseId, courseId), eq(courseFiles.purpose, purpose)];
  if (materialId) conditions.push(eq(courseFiles.materialId, materialId));
  if (assignmentId) conditions.push(eq(courseFiles.assignmentId, assignmentId));
  // Students see only their own submission files; teachers see everyone's.
  if (purpose === "submission" && !access.canManage) conditions.push(eq(courseFiles.uploadedBy, user.id));

  const files = await db
    .select({
      id: courseFiles.id,
      fileName: courseFiles.fileName,
      contentType: courseFiles.contentType,
      sizeBytes: courseFiles.sizeBytes,
      uploadedBy: courseFiles.uploadedBy,
      uploadedByName: users.fullName,
      createdAt: courseFiles.createdAt,
    })
    .from(courseFiles)
    .leftJoin(users, eq(courseFiles.uploadedBy, users.id))
    .where(and(...conditions))
    .orderBy(asc(courseFiles.createdAt));

  return NextResponse.json({ files });
}

export async function POST(req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  if (!access.canAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Refuse very large bodies before reading them into memory.
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxUploadBytes() + 64 * 1024) {
    return NextResponse.json({ error: `Files can be at most ${maxUploadBytes() / 1024 / 1024} MB.` }, { status: 413 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const purpose = String(form?.get("purpose") ?? "") as FilePurpose;
  const materialId = form?.get("materialId") ? String(form.get("materialId")) : null;
  const assignmentId = form?.get("assignmentId") ? String(form.get("assignmentId")) : null;

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  }
  if (!PURPOSES.includes(purpose)) return NextResponse.json({ error: "Invalid upload" }, { status: 400 });
  if (file.size > maxUploadBytes()) {
    return NextResponse.json({ error: `Files can be at most ${maxUploadBytes() / 1024 / 1024} MB.` }, { status: 413 });
  }
  const fileName = cleanFileName(file.name);
  const contentType = contentTypeFor(fileName);
  if (!contentType) {
    return NextResponse.json(
      { error: "This file type is not allowed. Use PDF, Office documents, text, images, ZIP or source code." },
      { status: 415 },
    );
  }

  // Check the file belongs to something in this course, and that this user may attach to it.
  if (purpose === "material") {
    if (!access.canManage) return NextResponse.json({ error: "Only teachers can add material." }, { status: 403 });
    const [m] = materialId
      ? await db
          .select({ id: courseMaterials.id })
          .from(courseMaterials)
          .where(and(eq(courseMaterials.id, materialId), eq(courseMaterials.courseId, courseId)))
          .limit(1)
      : [];
    if (!m) return NextResponse.json({ error: "Material not found" }, { status: 404 });
  } else {
    const [a] = assignmentId
      ? await db
          .select({ id: assignments.id })
          .from(assignments)
          .where(and(eq(assignments.id, assignmentId), eq(assignments.courseId, courseId)))
          .limit(1)
      : [];
    if (!a) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });

    if (purpose === "assignment" && !access.canManage) {
      return NextResponse.json({ error: "Only teachers can attach files to an assignment." }, { status: 403 });
    }
    if (purpose === "submission") {
      if (access.canManage) {
        return NextResponse.json({ error: "Teachers attach files to the assignment, not as a submission." }, { status: 403 });
      }
      const [sub] = await db
        .select({ status: submissions.status })
        .from(submissions)
        .where(and(eq(submissions.assignmentId, a.id), eq(submissions.studentId, user.id)))
        .limit(1);
      if (sub?.status === "returned") {
        return NextResponse.json({ error: "This work has already been graded." }, { status: 409 });
      }
    }
  }

  const [row] = await db
    .insert(courseFiles)
    .values({
      courseId,
      purpose,
      materialId: purpose === "material" ? materialId : null,
      assignmentId: purpose === "material" ? null : assignmentId,
      uploadedBy: user.id,
      fileName,
      contentType,
      sizeBytes: file.size,
      storageKey: "pending",
    })
    .returning({ id: courseFiles.id });

  const key = fileStorageKey(courseId, row.id);
  try {
    await storage().put(key, Buffer.from(await file.arrayBuffer()), { size: file.size, contentType });
  } catch (e) {
    console.error("file upload failed", e);
    await db.delete(courseFiles).where(eq(courseFiles.id, row.id));
    return NextResponse.json({ error: "Could not save the file. Please try again." }, { status: 500 });
  }
  await db.update(courseFiles).set({ storageKey: key }).where(eq(courseFiles.id, row.id));

  return NextResponse.json(
    { file: { id: row.id, fileName, contentType, sizeBytes: file.size, uploadedBy: user.id, uploadedByName: user.fullName } },
    { status: 201 },
  );
}
