// Meeting keys: created and shared OUT OF BAND, never through our servers.
//
// 1. When a host creates a meeting, their browser generates a random secret (128 bits).
// 2. Links carry it in the URL fragment:  https://meet.college.edu/m/abc-defg-hij#key=SECRET
//    Everything after "#" stays in the browser: it is never sent to our web server or LiveKit.
// 3. Every participant turns secret + meeting code into the same 256-bit key with PBKDF2.
// 4. From that master key we derive separate keys for video/audio frames and for chat (HKDF).
// 5. Everyone sees a short "safety code" derived from the key; comparing it proves everyone
//    has the same key.

const PBKDF2_ITERATIONS = 310_000; // OWASP recommendation for PBKDF2-HMAC-SHA256
const KEY_CONTEXT = "secure-call/v1/room-key/";

/** A new random secret, URL-safe (22 characters = 128 bits). */
export function generateRoomSecret(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(16)));
}

/** secret + room -> 32 key bytes. Slow on purpose, so passphrases are hard to brute-force. */
export async function deriveRoomKey(secret: string, room: string): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(KEY_CONTEXT + room), iterations: PBKDF2_ITERATIONS },
    base,
    256,
  );
}

/** A separate AES-GCM key for chat, derived from the master key (domain separation). */
export async function deriveChatKey(master: ArrayBuffer): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", master, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode("secure-call/v1/chat") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Safety code shown to every participant, e.g. "4821 0937 5512".
 *  It's a hash of the key, so it reveals nothing about the key itself. */
export async function safetyCode(key: ArrayBuffer): Promise<string> {
  const tagged = new Uint8Array([...new TextEncoder().encode("safety-code"), ...new Uint8Array(key)]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", tagged));
  const n = new DataView(digest.buffer).getBigUint64(0) % BigInt(1e12);
  return n.toString().padStart(12, "0").replace(/(\d{4})(?=\d)/g, "$1 ");
}

// ---------- links ----------

export function meetingLink(room: string, secret: string, hostKey?: string): string {
  const frag = new URLSearchParams({ key: secret });
  if (hostKey) frag.set("host", hostKey);
  return `${window.location.origin}/m/${room}#${frag.toString()}`;
}

export interface MeetingSecrets {
  secret?: string;
  hostKey?: string;
}

/** Reads #key= and #host= from the address bar, remembers them for this tab (so a refresh
 *  keeps working) and removes them from the address bar (history, screenshots, screen shares). */
export function readMeetingSecrets(room: string): MeetingSecrets {
  const storeKey = `secure-call:${room}`;
  const frag = new URLSearchParams(window.location.hash.slice(1));
  let found: MeetingSecrets = { secret: frag.get("key") ?? undefined, hostKey: frag.get("host") ?? undefined };
  if (found.secret) {
    try {
      sessionStorage.setItem(storeKey, JSON.stringify(found));
    } catch {}
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  } else {
    try {
      found = JSON.parse(sessionStorage.getItem(storeKey) ?? "{}");
    } catch {}
    // A class this browser started (see rememberHostedMeeting) can be reopened from the LMS.
    if (!found.secret) found = readHostedMeeting(room) ?? found;
  }
  return found;
}

export function rememberMeetingSecrets(room: string, s: MeetingSecrets) {
  try {
    sessionStorage.setItem(`secure-call:${room}`, JSON.stringify(s));
  } catch {}
}

// --- Live classes started from a course -------------------------------------------------
// The teacher's browser creates the key. It is kept ONLY in this browser (localStorage), never
// sent to the server, so reloading the course page or opening the room in another tab still
// works. On another device the teacher uses the host link they copied.

const hostedKey = (room: string) => `secure-call:hosted:${room}`;

export function rememberHostedMeeting(room: string, s: MeetingSecrets) {
  try {
    localStorage.setItem(hostedKey(room), JSON.stringify(s));
  } catch {}
  rememberMeetingSecrets(room, s);
}

/** Raw stored value (a string, so it can be used as a stable useSyncExternalStore snapshot). */
export function readHostedMeetingRaw(room: string): string | null {
  try {
    return localStorage.getItem(hostedKey(room));
  } catch {
    return null;
  }
}

export function readHostedMeeting(room: string): MeetingSecrets | null {
  const raw = readHostedMeetingRaw(room);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MeetingSecrets;
  } catch {
    return null;
  }
}

export function forgetHostedMeeting(room: string) {
  try {
    localStorage.removeItem(hostedKey(room));
  } catch {}
}

/** Accepts a bare key or a whole invite link pasted into the key field, and returns the key. */
export function extractMeetingKey(input: string): string {
  const text = input.trim();
  const hash = text.indexOf("#");
  if (hash === -1) return text;
  return new URLSearchParams(text.slice(hash + 1)).get("key") ?? text;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
