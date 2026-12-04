# System Architecture

This document explains how **DAU LMS & Secure Call** works end to end — covering both the **zero-knowledge E2EE video conferencing engine** and the **PostgreSQL-backed Learning Management System (LMS)**.

## Architecture at a Glance: Client–Server with Two Planes

![System architecture](diagrams/architecture.png)

The system is a client–server design split into two **planes** that never share a path:

- **Control plane (pages, API, data):** browser → Caddy (HTTPS) → Next.js server → PostgreSQL and file storage
  (disk or S3). The Next.js server holds all LMS and meeting rules; the browser never talks to the database or
  storage directly.
- **Media plane (calls):** browser → LiveKit SFU → other browsers over WebRTC. Every frame is encrypted in the
  sender's browser and decrypted in the receivers' browsers, so the SFU forwards ciphertext it cannot read.
- **The meeting key** goes from browser to browser only (the `#key=` fragment of the invite link). Neither the
  Next.js server nor LiveKit ever receives it.
- **Between the servers:** the Next.js server drives LiveKit through its room API (create, admit, end), and
  LiveKit reports joins and leaves back through **signed webhooks**, which fill live-class attendance.

Why two planes: an SFU is needed for large classes (one upload per sender), but routing media through the
server that also stores LMS data would put the key and the media in the same place. Keeping them apart lets the
LMS be an ordinary, well-protected web application while calls stay end-to-end encrypted.

### Diagrams

All diagrams are in [diagrams/](diagrams/) as editable SVG plus PNG:

| Diagram | File |
| --- | --- |
| System architecture | [architecture.svg](diagrams/architecture.svg) |
| Flow 1: sign-in and session | [flow-login.svg](diagrams/flow-login.svg) |
| Flow 2: live class, key sharing, automatic attendance | [flow-live-class.svg](diagrams/flow-live-class.svg) |
| Flow 3: assignment upload, grading, notification | [flow-assignment.svg](diagrams/flow-assignment.svg) |
| Flow 4: recording a live class | [flow-recording.svg](diagrams/flow-recording.svg) |
| Flow 5: path of one encrypted frame | [flow-frame-path.svg](diagrams/flow-frame-path.svg) |
| Database (ER diagram) | [er-diagram.svg](diagrams/er-diagram.svg) |

---

## 1. The E2EE Problem & Solution

**WebRTC** encrypts media on the wire with **DTLS-SRTP**, but only *hop-by-hop*: browser to server, server to browser.

In group calls with more than 3–4 participants, mesh peer-to-peer connections exhaust upload bandwidth. Group calls therefore use a **Selective Forwarding Unit (SFU)** (here, **LiveKit**): each participant uploads one stream, and the SFU forwards it to subscribers. Because a standard SFU terminates DTLS-SRTP to inspect RTP headers and forward packets, the server operator can normally access unencrypted audio and video.

**DAU Secure Call** adds a second, end-to-end encryption layer inside a dedicated **Web Worker** (`RTCRtpScriptTransform`) *before* DTLS-SRTP:

```
 Alice's browser                     LiveKit SFU                     Bob's browser
 ┌──────────────┐                ┌──────────────────┐            ┌──────────────┐
 │ camera       │                │                  │            │      display │
 │   ↓ encoder  │                │  forwards bytes  │            │  decoder ↑   │
 │ [VP8/Opus]   │                │  it cannot read  │            │ [VP8/Opus]   │
 │   ↓ WORKER: encrypt (key K)   │                  │  WORKER: decrypt (key K) ↑  │
 │ [ciphertext] ──DTLS-SRTP──▶   │ [ciphertext] ────┼─DTLS-SRTP──▶ [ciphertext] │
 └──────────────┘                └──────────────────┘            └──────────────┘
              key K travels only via the invite link (#key=...), never via a server
```

The SFU strips DTLS-SRTP as usual, but sees only authenticated ciphertext.

---

## 2. Technology Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Web & API** | Next.js `16.4.6` (App Router, standalone), React `19.3`, TypeScript, Tailwind CSS v4 | UI & Node.js REST API (`src/app/api/*`) in a single deployable server |
| **Database** | PostgreSQL 17 + Drizzle ORM (`drizzle-orm`) | Users, sessions, RBAC, courses, stream, assignments, grades, attendance, recordings, notifications, audit log |
| **Recording** | Host browser: canvas + WebAudio + `MediaRecorder` (WebM VP8/Opus); server: `ffmpeg -c copy` | Records meetings and lectures without the server ever holding the meeting key |
| **File Storage** | Local disk (`/app/data`) or any S3-compatible bucket (`@aws-sdk/client-s3`) | Recordings and uploaded logos; switched with `STORAGE_DRIVER` |
| **Media SFU & TURN** | LiveKit Server `v1.13.11` + built-in TURN | WebRTC media routing, simulcast, dynacast, waiting rooms, webhooks |
| **HTTPS / Reverse Proxy** | Caddy `2.11.9` (production) | Automatic TLS certificates; routes `/rtc`, `/twirp` to LiveKit and `/` to Next.js |
| **Frame Interception** | `RTCRtpScriptTransform` + Web Worker (`e2ee.worker.ts`) | Off-main-thread per-frame encryption/decryption |
| **Ciphers** | WebCrypto `AES-256-GCM`; libsodium WASM `XChaCha20-Poly1305` | Authenticated Encryption with Associated Data (AEAD) |
| **Key Exchange** | URL `#fragment` + `PBKDF2-SHA256` (310,000 rounds) + `HKDF` | Zero-server-knowledge key derivation & 12-digit safety code |
| **Encrypted Chat** | `AES-256-GCM` over LiveKit Data Channel | End-to-end encrypted text chat |
| **Interface** | ERP-consistent theme: official DAU logos, Montserrat (`next/font`), charcoal + coral-red tokens in `globals.css` | Matches the college ERP; light default, dark via one toggle |

---

## 3. Large-Class Architecture (300–400+ Participants)

Two meeting presets share the same codebase and differ by defaults stored in LiveKit room metadata (`{ title, kind, waitingRoom, everyoneCanShare }`):

| Setting | Meeting (`meeting`) | Lecture / Class (`lecture`) |
| --- | --- | --- |
| **Waiting Room** | Off | On |
| **Who Can Share Screen** | Everyone | Host only |
| **Participants' Camera at Join** | On | Off |
| **Participants' Mic at Join** | Off | Off |

### Scaling Mechanisms
1. **Viewport-Only Video Subscription:** `autoSubscribe: false` paired with `setVisible`. The gallery paginates 4–16 tiles per page; presenter layout shows the shared screen plus at most 6 tiles. Browsers only subscribe to and decrypt video tiles currently on screen.
2. **Simulcast + Adaptive Stream + Dynacast:** Cameras publish 3 quality layers; Adaptive Stream picks the smallest layer fitting each tile; Dynacast pauses encoding layers nobody is watching.
3. **Separate Audio Subscription:** All unmuted audio tracks are subscribed independently of video pagination.
4. **Animation-Frame UI Batching:** High-frequency participant/track events are batched to one React render per animation frame.
5. **Single-Port UDP Multiplexing:** All participant media shares UDP port `7882` (with TCP `7881` and TURN `3478` fallbacks).
6. **Low Per-Frame Crypto Cost:** ~0.22 ms (AES-GCM) / ~0.46 ms (XChaCha20) per frame inside the Web Worker, keeping main-thread long tasks at 0.

---

## 4. Cryptographic Frame Format

Code: [`web/src/crypto/frameFormat.ts`](../web/src/crypto/frameFormat.ts)

```
[ clear header ][ ciphertext + 16-byte AEAD tag ][ nonce ][ keyIndex: 1 B ][ cipherId: 1 B ]
```

- **Clear Header:** `10` bytes for a VP8 keyframe, `3` bytes for a VP8 delta frame, `1` byte for an Opus audio frame. The RTP packetizer and SFU need these bytes (keyframe flag, picture dimensions) to packetize and route video. They are passed as **Additional Authenticated Data (AAD)** so any tampering fails AEAD verification.
- **Codec Constraints:** VP8 (`publishDefaults.videoCodec = "vp8"`) is enforced and RED (redundant audio) is disabled so headers remain predictable.
- **Nonce Construction:**
  - `AES-256-GCM` (`cipherId = 1`): `12` bytes = `4`-byte random per-worker prefix + `8`-byte monotonic frame counter.
  - `XChaCha20-Poly1305` (`cipherId = 2`): `24` random bytes per frame via `sodium.randombytes_buf`.
- **Fail-Closed Policy:** In encrypting modes, if no key is loaded, `e2ee.worker.ts` drops outgoing frames rather than transmitting plaintext. Frames failing decryption are dropped and the decoder requests a fresh keyframe.

---

## 5. Out-of-Band Key Exchange & Safety Code

Code: [`web/src/crypto/keys.ts`](../web/src/crypto/keys.ts)

1. **Secret Generation:** The host's browser generates a 128-bit random URL-safe secret (`generateRoomSecret()`).
2. **Fragment Transport:** Invite links use `/m/<code>#key=<secret>`. Browsers never send URL `#fragment` values in HTTP requests, so neither Next.js nor LiveKit ever sees the secret.
3. **Tab-Scoped Storage & Address Bar Scrubbing:** On load, the client reads `#key=` (and `#host=` if present), stores them in `sessionStorage` for tab-refresh resilience, and strips them from `window.location` via `history.replaceState`.
4. **Key Derivation:**
   - **Master / Media Key (256-bit):** `PBKDF2-SHA256(secret, "secure-call/v1/room-key/" + roomCode, 310_000)`
   - **Chat Key (AES-256-GCM):** `HKDF-SHA256(masterKey, salt="", info="secure-call/v1/chat")`
5. **Safety Code:** `SHA-256("safety-code" || masterKey)` truncated to a 12-digit code (`XXXX XXXX XXXX`) for verbal/visual verification.

---

## 6. Host Authorization Without Storing Keys

- **Host Key:** `POST /api/meetings` (and `POST /api/courses/:courseId/live`) computes `hostKey = HMAC-SHA256(HOST_KEY_SECRET, roomCode).slice(0, 32)` (base64url).
- **Verification:** `POST /api/token` and `POST /api/moderate` verify `hostKey` using `crypto.timingSafeEqual`.
- **Participant Attributes:** LiveKit JWT tokens embed server-controlled `attributes` (`role: "host" | "participant"`, `status: "admitted" | "waiting"`). Participants can only update their own `hand` attribute for hand-raising.

---

## 7. Critical Browser Finding: The Chrome Transform Timing Pitfall

During development, testing revealed that **Chrome silently ignores an `RTCRtpScriptTransform` attached to an `RTCRtpSender` or `RTCRtpReceiver` after peer-connection negotiation**, causing frames to bypass encryption completely.

To guarantee 100% interception in `web/src/hooks/useMeeting.ts` and `web/src/crypto/E2EEManager.ts`:
- **Senders** are attached immediately on LiveKit's `LocalSenderCreated` event (pre-negotiation).
- **Receivers** are attached inside the peer connection's `track` event (`mediaTrackAdded` via `room.installExtensions({ onEngineCreated })`).
- **Attach Once:** `E2EEManager.attachOnce()` uses a `WeakMap` so reused transceivers are never re-attached; only statistics labels are updated (`label()`).
- **`singlePeerConnection: false`:** Disables LiveKit's pre-negotiated empty receive slots so every receive transform attaches on time.

---

## 8. LMS & Database Architecture

The LMS layer uses **PostgreSQL 17** and **Drizzle ORM** (`web/src/db/schema.ts`, 31 tables) with:
- **Session Auth:** `scrypt` password hashing + HMAC-SHA256 signed `lms_session` HTTP-only cookies backed by the `sessions` table (7-day TTL).
- **RBAC:** System roles (`super_admin`, `admin`, `faculty`, `staff`, `student`) and per-course roles (`instructor`, `co_instructor`, `ta`, `student`, `auditor`).
- **Accounts:** no public sign-up; admins create users (single or CSV), each with an individual one-time password that must be changed at first sign-in; admins can reset passwords; an audit log records sign-ins and administrative actions.
- **Key-safe live classes:** the teacher's browser creates and keeps the meeting key; the student link is shared outside the LMS, and every content API rejects text containing a meeting key (`lib/meeting-key-guard.ts`), so keys never reach the database.
- **Recording:** the host's browser composes the call, records it and uploads 10-second pieces (`/api/recordings/*`); the server joins them with `ffmpeg` and stores them on disk or S3. Saved recordings are protected by LMS permissions, not by E2EE (see [recordings.md](recordings.md)).
- **Notifications:** enrolment, announcements, assignments, published quizzes, grades and ready recordings (`/api/notifications`).
- **Course files:** uploads for materials, assignments and submissions go through the same storage layer as recordings (`files/<courseId>/<fileId>`), with a type whitelist and sandboxed downloads.
- **Quizzes:** questions are sent to a student only during an attempt, answers are marked on the server, and correct answers are revealed only when the student has no attempts left or the quiz is past due.
- **Progress and badges:** computed on request from submissions, quiz attempts and attendance (`lib/gamification.ts`), so nothing extra is stored.
- **Attendance:** manual registers plus **automatic attendance for live classes**. Signed-in course members get the LiveKit identity `u_<userId>`; LiveKit's signed webhooks (`POST /api/webhooks/livekit`, verified via `WebhookReceiver`) record joins, leaves and time in class in `attendance_records` (present within 10 minutes, otherwise late). The webhook carries only identities and times, never media or keys.
- **Teacher analytics:** computed on request from submissions, quiz attempts and attendance (`lib/analytics.ts`); flags students with missing work, low attendance or low scores.

---

## 9. Threat Model

**Protected against:**
- Compromise or inspection of the LiveKit SFU, hosting provider, or server-side recordings.
- Network eavesdroppers (mitigated by both DTLS-SRTP and inner AEAD encryption).
- Frame tampering in transit (AEAD tag verification drops modified frames).

**Known limitations (by design / future roadmap):**
- **Metadata:** The SFU and web server still observe room membership, join/leave timestamps, and packet sizes.
- **LMS content is not E2EE:** notes, course files and quiz answers are protected by LMS permissions on the server (like recordings).
- **Shared Room Key:** All participants in a room derive the same key; a participant with the link can forward it or spoof frames from another member (mitigable with per-sender MLS/signatures in future work).
- **No Automatic Mid-Call Key Rotation:** `keyIndex` is reserved in the frame trailer for future key rotation when participants leave.
- **Endpoint / Web Server Trust:** Inherent to web-based E2EE, a compromised client device or maliciously modified JS bundle could exfiltrate keys.
