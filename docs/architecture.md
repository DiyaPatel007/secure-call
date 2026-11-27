# Architecture

This document explains how **DAU Secure Call** (customized for Dhirubhai Ambani University, formerly DA-IICT) works and every concept it uses, from the beginning.

## 1. The problem

**WebRTC** is the browser technology for real-time audio and video. Media is always encrypted
on the wire with **DTLS-SRTP**, but only *hop by hop*: browser to server, server to browser.

With more than 3–4 people, each browser can't send its video to everyone else directly
(upload bandwidth runs out). So group calls use an **SFU** (Selective Forwarding Unit): every
participant sends one stream to the server, which forwards it to the others.

The catch: to forward media, a normal SFU **terminates** DTLS-SRTP, so the server holds
everyone's audio and video in readable form. Whoever runs (or breaks into) the server can watch.

## 2. The idea

Add a second layer of encryption that the server is never part of:

```
 Alice's browser                     LiveKit SFU                     Bob's browser
 ┌──────────────┐                ┌──────────────────┐            ┌──────────────┐
 │ camera       │                │                  │            │      display │
 │   ↓ encoder  │                │  forwards bytes  │            │  decoder ↑   │
 │ [frame]      │                │  it cannot read  │            │ [frame]      │
 │   ↓ WORKER: encrypt (key K)   │                  │  WORKER: decrypt (key K) ↑  │
 │ [ciphertext] ──DTLS-SRTP──▶   │ [ciphertext] ────┼─DTLS-SRTP──▶ [ciphertext] │
 └──────────────┘                └──────────────────┘            └──────────────┘
              key K travels only via the invite link (out of band), never via a server
```

The server removes the outer DTLS-SRTP layer as usual, but finds only our ciphertext inside.

## 3. Components

| Component | Technology | Why |
| --- | --- | --- |
| SFU | LiveKit (Docker) | API-first, easy to self-host, doesn't interfere with custom transforms |
| TURN | LiveKit's built-in TURN | Relays media for people behind strict firewalls; one less server than coturn |
| HTTPS / routing | Caddy (Docker) | Automatic certificates; one domain for app, API and LiveKit signaling |
| Backend API | Next.js route handlers on Node.js + `livekit-server-sdk` | Meetings, tokens, host actions; keeps secrets off the browser |
| Web app | Next.js, React, TypeScript, Tailwind, `livekit-client`, lucide icons | UI |
| Frame interception | `RTCRtpScriptTransform` | Standard API giving a Web Worker every encoded frame |
| Ciphers | WebCrypto AES-256-GCM; libsodium (WASM) XChaCha20-Poly1305 | Authenticated encryption |
| Key exchange | Invite-link URL fragment + PBKDF2 + safety code | No server ever sees the key |
| Chat | AES-GCM over LiveKit's data channel, key derived with HKDF | Chat is end-to-end encrypted too |

### Why Next.js (and Node.js)

Next.js runs on Node.js: its server part *is* a Node program. We use it for both the UI and the
backend API (`src/app/api/*`), so production is a single Node process on a single internal port,
and future LMS features (college login, schedules, attendance) have a natural home.

## 3b. Meeting types and large-meeting design (300+ participants)

Two meeting types share all the code and differ only in defaults (stored in the LiveKit room metadata
as `{ title, kind, waitingRoom, everyoneCanShare }`, changeable by the host during the meeting):

| | Meeting (faculty, committee, general) | Lecture / class |
| --- | --- | --- |
| Waiting room | off | on |
| Who can share screen | everyone | host only |
| Participants' camera at join | on | off |
| Microphone at join | off | off |

| Problem | What we do |
| --- | --- |
| 300 videos can't be shown or downloaded | Gallery shows 4–16 tiles per page (by screen width); presenter layout shows the screen plus ≤ 6 tiles. **Only cameras on screen are subscribed** (`autoSubscribe: false` + `setVisible`) |
| Noise and bandwidth when 300 people join | Everyone joins **muted**; in lectures cameras start **off**; the host can **mute all** |
| Different screen sizes | **Simulcast**: each camera is sent in 3 qualities; **adaptive stream** picks the smallest that fits the tile; **dynacast** stops encoding qualities nobody watches |
| UI lag from hundreds of events | Re-renders are batched to one per animation frame |
| Audio of people not on screen | All audio is subscribed separately from video tiles (only unmuted mics publish audio) |
| Uninvited guests | **Waiting room**: people join with no permissions until admitted |
| Firewall-friendliness | All media through **one UDP port (7882)** + TCP 7881 fallback + TURN, not a port range |
| Decryption cost | Each browser decrypts only what it shows: ≈ 0.2 ms per frame |

### Roles without a database

- `POST /api/meetings` creates a LiveKit room (settings in room metadata) and returns a
  **host key = HMAC(server secret, meeting code)**. The server can verify it later without storing anything.
- `POST /api/meeting-info` returns only the title and type, so the join screen can show them.
- The host's link is `/m/<code>#key=<meeting key>&host=<host key>`; participants get `/m/<code>#key=<meeting key>`.
  Both secrets sit in the URL fragment, so they are never sent in a page request.
- `POST /api/token` checks the host key and issues a LiveKit token: the host gets `roomAdmin` and all
  sources; participants get camera + mic, plus screen sharing when `everyoneCanShare` is on (or no
  permissions while waiting). Roles are stored as server-set participant **attributes** (`role`, `status`),
  which clients can trust.
- `POST /api/moderate` (host key required) admits/denies, mutes, removes, lowers hands, toggles the
  waiting room or screen sharing for everyone (re-applying permissions to people already inside), or
  ends the meeting through LiveKit's server API.
- Raised hands are a participant attribute each person sets for themselves (`hand = timestamp`).

### Concepts in one paragraph each

- **Docker / Compose**: runs servers in isolated containers from images; `docker-compose.yml`
  lists them and their ports so `docker compose up -d` starts everything identically on any machine.
- **STUN / TURN / NAT**: home routers hide devices behind one public IP (NAT). STUN tells a
  device its public address; TURN relays traffic when no direct path works.
- **JWT access token**: a signed pass (`room`, `identity`, permissions, expiry). LiveKit checks the
  signature with the shared secret. The token service signs them so the browser never sees the secret.
- **Web Worker**: JavaScript running on a separate thread. Encrypting 30+ frames per second per
  stream on the main thread would make the UI stutter; in a worker it doesn't.
- **Encoded frame**: the compressed output of the video encoder (VP8 here), one per picture,
  before it's split into network packets.
- **AEAD (authenticated encryption)**: AES-GCM and XChaCha20-Poly1305 both encrypt *and* add a
  16-byte tag. If a single bit is changed, decryption fails instead of producing garbage.
- **Nonce**: a number used once per encryption with a given key. Reusing one with AES-GCM breaks
  its security, so ours combine a random per-participant prefix with a frame counter.
- **WebAssembly (WASM)**: compiled code (here libsodium, written in C) running in the browser at
  near-native speed.
- **PBKDF2**: turns a password or secret into a key, deliberately slowly (310,000 rounds), so
  guessing passphrases is expensive.

## 4. The frame format

```
[ clear header ][ ciphertext + 16-byte tag ][ nonce ][ keyIndex: 1 byte ][ cipherId: 1 byte ]
```

- **Clear header**: 10 bytes for a VP8 keyframe, 3 for a VP8 delta frame, 1 for Opus audio.
  The packetizer and the SFU read these bytes (keyframe flag, picture size). They reveal nothing
  about the picture, and they are authenticated as AAD, so changing them breaks the tag.
- **nonce**: 12 bytes (AES-GCM) or 24 bytes (XChaCha20).
- **keyIndex**: allows key rotation later without breaking frames already in flight.
- **cipherId**: 1 = AES-GCM, 2 = XChaCha20. Receivers detect the cipher automatically.

Code: [`web/src/crypto/frameFormat.ts`](../web/src/crypto/frameFormat.ts).

We force the VP8 codec (`publishDefaults.videoCodec`) because the header sizes are codec
specific, and turn off RED (redundant audio), which would wrap already-encrypted frames.

## 5. Out-of-band key exchange (Stage 6)

1. **Create meeting** (host): the server creates the room; the host's **browser** generates a
   random 128-bit meeting key. The server never sees it.
2. The invite link is `https://meet.college.edu/m/<code>#key=<meeting key>`. The text after `#` is the
   URL *fragment*: browsers never send it in any HTTP request, so neither our server nor LiveKit can
   see it. The host shares the link over a channel they trust (LMS, email, staff group).
3. On opening the link, the app reads the key, keeps it for this tab only (sessionStorage, so a
   refresh works), and **removes it from the address bar**.
4. Every participant derives the same 256-bit master key: `PBKDF2-SHA256(secret, "secure-call/v1/room-key/" + code, 310000)`.
   Media uses it directly; chat uses a separate key derived with HKDF (`info = "secure-call/v1/chat"`).
5. Everyone sees a **safety code**, a 12-digit number derived from a hash of the key. The host reads it
   aloud; anyone with a different code has a different key (and sees "Can't decrypt").

Late joiners need nothing special: they hold the same meeting key and start at the next keyframe.
With everyone sharing one link, encryption protects against the server, the hosting provider and
outsiders, **not** against a participant forwarding the link (just like a door code).

Code: [`web/src/crypto/keys.ts`](../web/src/crypto/keys.ts).

## 6. The Chrome timing pitfall (important finding)

During Stage 4 we found that **Chrome silently ignores a transform attached to a sender or
receiver after its connection has been negotiated**. Frames then bypass the worker, so an
"encrypted" call would actually send plain video. We proved it with an isolated test (frames
counted: attached before negotiation = 134, after = 0; same for receivers: 156 vs 0).

Consequences in `useMeeting.ts`:

- **Senders** are attached on LiveKit's `LocalSenderCreated` event, right after the sender is
  created and before negotiation.
- **Receivers** are attached inside the peer connection's `track` event (LiveKit's engine re-emits
  it as `mediaTrackAdded`; we subscribe through `room.installExtensions(...onEngineCreated)` so it
  also works if LiveKit rebuilds its engine after a network failure).
- **Attach once per sender/receiver** (`E2EEManager.attachOnce`). LiveKit reuses receivers when
  people leave and join; a second, late transform would replace the working one and be ignored.
  We only relabel the statistics.
- **`singlePeerConnection: false`**. LiveKit's default single-connection mode pre-negotiates empty
  receive slots before anyone joins, which makes every receive transform "late".
- The worker **drops** frames rather than sending plaintext if it has no key.

The diagnostics panel shows per-stream frame counters, so a bypassed transform is immediately visible (0 frames).

## 7. Threat model, honestly

Protected against:

- The SFU operator, the hosting provider, anyone with access to the server or its recordings.
- Network attackers (they face DTLS-SRTP *and* our layer).
- Tampering with frames in transit (AEAD tag check fails and the frame is dropped).

Not protected against (known limitations / future work):

- **Metadata**: the server still sees who is in which room, when, and roughly how much they send.
- **Insiders**: everyone in the room shares one key, so a participant could forge frames that look
  like they came from another participant. Per-sender keys or signatures would fix this.
- **No forward secrecy / rotation**: one key per room. `keyIndex` is in the frame format so
  rotation (e.g. when someone leaves) can be added later.
- **Compromised endpoint or a malicious web server**: if the JavaScript served to you is changed,
  it can leak the key. This is inherent to web-based E2EE.
- The clear header leaks frame type and size (not content).

## 8. Where the code is

```
web/src/crypto/                Yug Tejani: no React, no UI
  protocol.ts                  message contract (types shared by main thread and worker)
  e2ee.worker.ts               the Web Worker: per-frame encrypt / decrypt / passthrough
  ciphers.ts                   AES-GCM (WebCrypto) and XChaCha20 (libsodium WASM)
  frameFormat.ts               header sizes, packing and parsing the trailer
  keys.ts                      meeting key, PBKDF2/HKDF, safety code, links
  chat.ts                      encrypted chat messages
  E2EEManager.ts               main-thread side: creates the worker, attaches transforms
web/src/hooks/useMeeting.ts    Shreyash Dutta + Yug Tejani: LiveKit room, roles, subscriptions, chat, E2EE wiring
web/src/components/meeting/    Shreyash Dutta: MeetingRoom, PreJoin, CallView, Tile, ControlBar, panels
web/src/app/page.tsx           Shreyash Dutta: home (create a meeting or lecture / join one)
web/src/app/m/[room]/          Shreyash Dutta: the meeting page (/m/abc-defg-hij)
web/src/app/api/               Diya Patel: meetings, meeting-info, token, moderate (Node.js)
web/src/server/livekit.ts      Diya Patel: permissions, host keys, LiveKit server API
docker-compose.yml               Root Compose: LiveKit + containerized web app (local / dev)
web/Dockerfile                 Multi-stage Node 24 Alpine standalone container for web
web/public/dau.png             DAU (formerly DA-IICT) logo
infra/                         Diya Patel: LiveKit (dev/prod), Caddy, production Compose
```
