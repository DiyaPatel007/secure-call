import "server-only";
import { recordings } from "@/db/schema";
import { getCourseAccess } from "@/lib/auth/course-access";
import { isAdminRole, type SessionUser } from "@/lib/auth/session";

export type RecordingRow = typeof recordings.$inferSelect;

// Who may watch a recording:
//   course live class -> everyone enrolled in the course (and admins)
//   quick meeting     -> the person who recorded it (and admins)
export async function canViewRecording(user: SessionUser, rec: RecordingRow): Promise<boolean> {
  if (isAdminRole(user.role) || rec.createdBy === user.id) return true;
  if (!rec.courseId) return false;
  const access = await getCourseAccess(rec.courseId, user);
  return !!access?.canAccess;
}

// Who may delete it: the recorder, the course's teachers, admins.
export async function canDeleteRecording(user: SessionUser, rec: RecordingRow): Promise<boolean> {
  if (isAdminRole(user.role) || rec.createdBy === user.id) return true;
  if (!rec.courseId) return false;
  const access = await getCourseAccess(rec.courseId, user);
  return !!access?.canManage;
}

export const chunkKey = (id: string, index: number) =>
  `recordings/${id}/chunks/${String(index).padStart(6, "0")}.webm`;
export const finalKey = (id: string) => `recordings/${id}/recording.webm`;
export const recordingPrefix = (id: string) => `recordings/${id}/`;

/** Largest single uploaded piece (a 10-second piece is normally 1-3 MB). */
export const MAX_CHUNK_BYTES = 50 * 1024 * 1024;
/** Largest whole recording; RECORDING_MAX_MB in .env, default 4 GB (about 4-5 hours). */
export const maxRecordingBytes = () => Number(process.env.RECORDING_MAX_MB ?? 4096) * 1024 * 1024;
