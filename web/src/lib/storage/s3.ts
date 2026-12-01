import "server-only";
import type { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { checkKey, type ByteRange, type ObjectStorage } from "./index";

// Any S3-compatible object storage (AWS S3, MinIO, Cloudflare R2, Wasabi, GCS interoperability).
// Enabled with STORAGE_DRIVER=s3; see lib/storage/index.ts for the settings.
export class S3Storage implements ObjectStorage {
  private readonly bucket: string;
  private readonly client: S3Client;

  constructor() {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error("STORAGE_DRIVER=s3 needs S3_BUCKET (and S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY).");
    this.bucket = bucket;
    this.client = new S3Client({
      region: process.env.S3_REGION || "us-east-1",
      endpoint: process.env.S3_ENDPOINT || undefined, // e.g. http://minio:9000 for storage on campus
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true", // MinIO needs this
      credentials:
        process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
          : undefined, // fall back to the standard AWS credential chain
    });
  }

  async put(key: string, body: Buffer | Readable, opts?: { size?: number; contentType?: string }) {
    const isBuffer = Buffer.isBuffer(body);
    if (!isBuffer && opts?.size === undefined) throw new Error("S3 put of a stream needs its size");
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: checkKey(key),
        Body: body,
        ContentLength: isBuffer ? body.length : opts?.size,
        ContentType: opts?.contentType,
      }),
    );
  }

  async get(key: string, range?: ByteRange) {
    const size = await this.size(key);
    if (size === null) return null;
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: checkKey(key),
        Range: range ? `bytes=${range.start}-${range.end}` : undefined,
      }),
    );
    return { body: res.Body as Readable, size };
  }

  async size(key: string): Promise<number | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: checkKey(key) }));
      return head.ContentLength ?? 0;
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: checkKey(key) }));
  }

  async deletePrefix(prefix: string) {
    checkKey(prefix);
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! }));
      if (keys.length > 0) {
        await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys } }));
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }
}
