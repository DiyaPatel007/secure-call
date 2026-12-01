import "server-only";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { checkKey, type ByteRange, type ObjectStorage } from "./index";

// Files on this server's disk, under STORAGE_DIR. In Docker that folder is the "lms_storage"
// volume, so recordings survive container rebuilds (back the volume up!).
export class LocalStorage implements ObjectStorage {
  private readonly root = path.resolve(process.env.STORAGE_DIR ?? "./data/storage");

  private file(key: string): string {
    const full = path.resolve(this.root, checkKey(key));
    if (!full.startsWith(this.root + path.sep)) throw new Error("Storage key escapes the storage folder");
    return full;
  }

  async put(key: string, body: Buffer | Readable): Promise<void> {
    const target = this.file(key);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    // Write to a temporary name first, so a half-written file is never served.
    const tmp = `${target}.part`;
    if (Buffer.isBuffer(body)) await fsp.writeFile(tmp, body);
    else await pipeline(body, fs.createWriteStream(tmp));
    await fsp.rename(tmp, target);
  }

  async get(key: string, range?: ByteRange) {
    const target = this.file(key);
    const size = await this.size(key);
    if (size === null) return null;
    const body = fs.createReadStream(target, range ? { start: range.start, end: range.end } : undefined);
    return { body, size };
  }

  async size(key: string): Promise<number | null> {
    try {
      return (await fsp.stat(this.file(key))).size;
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await fsp.rm(this.file(key), { force: true });
  }

  async deletePrefix(prefix: string): Promise<void> {
    // Only whole folders: "recordings/<id>/".
    if (!prefix.endsWith("/")) throw new Error("deletePrefix expects a folder prefix ending in /");
    await fsp.rm(this.file(prefix.slice(0, -1)), { recursive: true, force: true });
  }
}
