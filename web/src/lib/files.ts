import "server-only";
import { storage } from "@/lib/storage";

// Rules for files people upload to the LMS (lecture material, assignment attachments, submissions).
// The file is stored with the same storage layer as recordings (server disk or S3).

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
  // Source code is served as plain text and always downloaded, never run in the browser.
  c: "text/plain",
  cpp: "text/plain",
  h: "text/plain",
  java: "text/plain",
  py: "text/plain",
  js: "text/plain",
  ts: "text/plain",
  ipynb: "application/json",
};

/** Types the browser may show inline (everything else downloads). Never HTML or SVG. */
const INLINE = new Set(["application/pdf", "image/png", "image/jpeg"]);

export const ALLOWED_EXTENSIONS = Object.keys(TYPES);

export function maxUploadBytes(): number {
  const mb = Number(process.env.UPLOAD_MAX_MB) || 25;
  return mb * 1024 * 1024;
}

/** Content type for a file name, or null if that kind of file is not allowed. */
export function contentTypeFor(fileName: string): string | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return TYPES[ext] ?? null;
}

export function isInline(contentType: string): boolean {
  return INLINE.has(contentType);
}

/** Keeps a readable name but drops path parts and odd characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.replace(/[^\w.\- ()]+/g, "_").replace(/\s+/g, " ").trim();
  return (cleaned || "file").slice(0, 150);
}

export function fileStorageKey(courseId: string, fileId: string): string {
  return `files/${courseId}/${fileId}`;
}

export type FilePurpose = "material" | "assignment" | "submission";

/**
 * Removes the stored bytes of files whose rows are about to disappear (a material, an
 * assignment or a whole course being deleted: the database rows go with ON DELETE CASCADE).
 */
export async function removeStoredFiles(storageKeys: string[]): Promise<void> {
  await Promise.all(
    storageKeys.filter((k) => k !== "pending").map((k) => storage().delete(k).catch(() => {})),
  );
}
