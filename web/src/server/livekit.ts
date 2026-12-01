// Server-only helpers: LiveKit credentials, room service, permissions and host keys.
// Imported only by route handlers in src/app/api, so secrets never reach the browser.
import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Missing environment variable ${name} (see web/.env.example)`);
  return v;
}

export const config = {
  apiKey: () => env("LIVEKIT_API_KEY"),
  apiSecret: () => env("LIVEKIT_API_SECRET"),
  /** How this server reaches LiveKit's API (inside Docker: http://livekit:7880). */
  apiUrl: () => env("LIVEKIT_API_URL", "http://localhost:7880"),
  /** What browsers connect to. Empty = same host as the web page (wss://<host>). */
  publicUrl: () => process.env.LIVEKIT_PUBLIC_URL ?? "",
  hostKeySecret: () => env("HOST_KEY_SECRET"),
  maxParticipants: () => Number(process.env.MAX_PARTICIPANTS ?? 400),
};

let service: RoomServiceClient | null = null;
export function rooms(): RoomServiceClient {
  service ??= new RoomServiceClient(config.apiUrl(), config.apiKey(), config.apiSecret());
  return service;
}

// ---------- names ----------

/** Meeting codes like "abc-defg-hij". */
export function newRoomCode(): string {
  const letters = "abcdefghijkmnopqrstuvwxyz";
  const bytes = randomBytes(10);
  const s = Array.from(bytes, (b) => letters[b % letters.length]).join("");
  return `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7, 10)}`;
}
export const ROOM_PATTERN = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

export function newIdentity(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString("base64url")}`;
}

/** Display names: trimmed, no control characters, 1-40 characters. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
  return name.length ? name : null;
}

// ---------- host keys ----------
// The host's link carries a host key = HMAC(server secret, room). We can verify it without a
// database, and participants can't compute it.

export function hostKeyFor(room: string): string {
  return createHmac("sha256", config.hostKeySecret()).update(room).digest("base64url").slice(0, 32);
}

export function isHost(room: string, key: unknown): boolean {
  if (typeof key !== "string" || key.length !== 32) return false;
  const a = Buffer.from(hostKeyFor(room));
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- meeting settings (stored as LiveKit room metadata) ----------

/** "lecture": one main speaker, many listeners. "meeting": everyone takes part. */
export type MeetingKind = "lecture" | "meeting";

export interface MeetingMeta {
  title: string;
  kind: MeetingKind;
  waitingRoom: boolean;
  /** Whether participants (not only the host) may share their screen. */
  everyoneCanShare: boolean;
  /** True while the host records: every participant sees a "Recording" banner. */
  recording: boolean;
}

/** Defaults per meeting type; the host can change them later. */
export function defaultsFor(kind: MeetingKind, title: string): MeetingMeta {
  return kind === "lecture"
    ? { title, kind, waitingRoom: true, everyoneCanShare: false, recording: false }
    : { title, kind, waitingRoom: false, everyoneCanShare: true, recording: false };
}

export function parseMeta(raw: string | undefined): MeetingMeta {
  try {
    const m = JSON.parse(raw || "{}");
    const kind: MeetingKind = m.kind === "meeting" ? "meeting" : "lecture";
    return {
      title: String(m.title ?? "Meeting"),
      kind,
      waitingRoom: m.waitingRoom !== false,
      everyoneCanShare: m.everyoneCanShare === true,
      recording: m.recording === true,
    };
  } catch {
    return defaultsFor("lecture", "Meeting");
  }
}

// ---------- permissions ----------

function sources(meta: MeetingMeta): TrackSource[] {
  const s = [TrackSource.CAMERA, TrackSource.MICROPHONE];
  if (meta.everyoneCanShare) s.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  return s;
}

/** What an admitted (non-host) participant may do, for updateParticipant(). */
export function participantPermission(meta: MeetingMeta) {
  return {
    canSubscribe: true,
    canPublish: true,
    canPublishData: true,
    canPublishSources: sources(meta),
    canUpdateMetadata: true, // lets participants raise/lower their own hand (attributes)
  };
}

export async function makeToken(opts: {
  room: string;
  identity: string;
  name: string;
  role: "host" | "participant";
  waiting: boolean;
  meta: MeetingMeta;
}): Promise<string> {
  const at = new AccessToken(config.apiKey(), config.apiSecret(), {
    identity: opts.identity,
    name: opts.name,
    ttl: "6h",
    attributes: { role: opts.role, status: opts.waiting ? "waiting" : "admitted" },
  });
  if (opts.role === "host") {
    at.addGrant({
      room: opts.room,
      roomJoin: true,
      roomAdmin: true,
      canSubscribe: true,
      canPublish: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
    });
  } else if (opts.waiting) {
    // In the waiting room: connected, but can't see, hear, send or chat.
    at.addGrant({ room: opts.room, roomJoin: true, canSubscribe: false, canPublish: false, canPublishData: false });
  } else {
    at.addGrant({
      room: opts.room,
      roomJoin: true,
      canSubscribe: true,
      canPublish: true,
      canPublishData: true,
      canPublishSources: sources(opts.meta),
      canUpdateOwnMetadata: true,
    });
  }
  return at.toJwt();
}

/** Where browsers should connect, derived from the request when not configured. */
export function publicWsUrl(req: Request): string {
  const configured = config.publicUrl();
  if (configured) return configured;
  const url = new URL(req.url);
  const proto = (req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")) === "https" ? "wss" : "ws";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
