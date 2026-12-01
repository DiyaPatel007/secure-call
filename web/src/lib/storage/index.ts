import "server-only";
import type { Readable } from "node:stream";
import { LocalStorage } from "./local";
import { S3Storage } from "./s3";

// One small interface for every stored file (today: recordings). The code above it never knows
// where files live, so moving from the server's disk to the college's cloud storage is only a
// change of settings:
//
//   STORAGE_DRIVER=local (default)  files under STORAGE_DIR (a Docker volume on the server)
//   STORAGE_DRIVER=s3               any S3-compatible service: AWS S3, MinIO on campus,
//                                   Cloudflare R2, Wasabi, Google Cloud Storage (interop), ...
//                                   settings: S3_BUCKET, S3_REGION, S3_ENDPOINT,
//                                   S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE

export interface ByteRange {
  start: number; // first byte, inclusive
  end: number; //   last byte, inclusive
}

export interface ObjectStorage {
  /** Stores an object. `size` is required when `body` is a stream. */
  put(key: string, body: Buffer | Readable, opts?: { size?: number; contentType?: string }): Promise<void>;
  /** Reads an object (or part of it). Returns null if it doesn't exist. */
  get(key: string, range?: ByteRange): Promise<{ body: Readable; size: number } | null>;
  /** Total size in bytes, or null if the object doesn't exist. */
  size(key: string): Promise<number | null>;
  delete(key: string): Promise<void>;
  /** Deletes every object whose key starts with `prefix` (e.g. "recordings/<id>/"). */
  deletePrefix(prefix: string): Promise<void>;
}

/** Keys are made by our code, but check anyway: lowercase path segments only, no "..". */
export function checkKey(key: string): string {
  if (!/^[a-z0-9][a-z0-9/_.-]*$/.test(key) || key.includes("..") || key.includes("//")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return key;
}

let instance: ObjectStorage | null = null;

export function storage(): ObjectStorage {
  if (!instance) {
    instance = process.env.STORAGE_DRIVER === "s3" ? new S3Storage() : new LocalStorage();
  }
  return instance;
}
