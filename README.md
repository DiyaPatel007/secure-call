# DAU Secure Call

End-to-end encrypted video meetings for **Dhirubhai Ambani University (formerly DA-IICT)**: **lectures and online classes** (up to
~350 people), **faculty meetings**, Senate, committees, and other discussions. Video, audio, screen sharing and
chat are encrypted in each browser, so the server (LiveKit SFU) only forwards bytes it cannot read.

| Meeting type | Waiting room | Who can share screen | Participants' camera at join |
| --- | --- | --- | --- |
| **Meeting** (faculty, committee, general) | off by default | everyone | on |
| **Lecture / class** | on by default | host only | off |

Everyone joins with the microphone off. The host can change the waiting room and screen-sharing
rules at any time from the People panel.

**Host controls:** admit / deny / admit all, mute one or all, remove, lower hands, toggle waiting
room, toggle "everyone can share screen", end the meeting.
**Everyone:** camera, microphone, screen sharing (when allowed), raise hand, encrypted chat.

## Team

| Member | Role |
| --- | --- |
| **Diya Patel** | Infrastructure & signaling: LiveKit, TURN, Caddy, Docker, Node.js API |
| **Shreyash Dutta** | Frontend: user interface and meeting logic |
| **Yug Tejani** | Cryptography & parallel pipeline: Insertable Streams, Web Worker, ciphers, WASM, key exchange |

## Folder layout

| Folder / File | What it is | Owner |
| --- | --- | --- |
| `docker-compose.yml` | Root Docker Compose: runs `livekit` + containerized `web` together (SELinux `:Z` compatible) | Diya Patel |
| `infra/` | LiveKit (dev + production), Caddy (HTTPS), production Docker Compose | Diya Patel |
| `web/Dockerfile` | Multi-stage Node 24 Alpine image for the Next.js standalone app | Diya Patel |
| `web/src/app/api/`, `web/src/server/` | Node.js API inside Next.js: meetings, tokens, host actions | Diya Patel |
| `web/src/app/`, `web/src/components/`, `web/src/hooks/` | Dark-mode DAU-branded user interface (`web/public/dau.png`) and meeting logic | Shreyash Dutta |
| `web/src/crypto/` | E2EE pipeline: worker, ciphers, frame format, keys, encrypted chat | Yug Tejani |
| `docs/` | Architecture, message contract, validation, deployment, presentation, **full project guide (PDF)** | everyone |

## Run with Docker Compose (recommended)

From the project root (starts both LiveKit SFU and the containerized `web` app, using `.env` and SELinux-compatible `:Z` bind mounts):

```bash
docker compose up -d --build
```

> **Note:** If you previously started LiveKit from `infra/`, stop it first (`docker compose -f infra/docker-compose.yml down`) so port `7880` is free.

Then open http://localhost:3000 (choose **Meeting** or **Lecture / class**, create it, and share the invite link). To stop:

```bash
docker compose down
```

## Run it locally (without Docker for web)

Prerequisites: Docker Desktop running, Node.js 20.6+, Chrome 141+ / Firefox / Safari.

1. Start LiveKit:
   ```powershell
   cd infra
   docker compose up -d
   ```
2. Start the app (first time: `npm install`, then copy `.env.example` to `.env.local`):
   ```powershell
   cd web
   npm run dev
   ```
3. Open http://localhost:3000, choose **Meeting** or **Lecture / class**, create it, click **Enter meeting**.
   Open the **invite link** in another browser window (or a second Chrome profile) to join as a participant.

No webcam? Add `?test=1` to the meeting URL for a synthetic test-pattern camera, e.g.
`http://localhost:3000/m/abc-defg-hij?test=1#key=...`.

## Production (college server)

One domain with HTTPS, three containers (Caddy, LiveKit, the app). See [docs/deployment.md](docs/deployment.md).

```bash
cd infra
cp .env.prod.example .env && cp livekit.prod.example.yaml livekit.prod.yaml   # then edit both
docker compose -f docker-compose.prod.yml up -d --build
```

## Ports

| Port | Development | Production |
| --- | --- | --- |
| 3000 | web app | (internal) |
| 80 / 443 | — | Caddy: app, API, LiveKit signaling (HTTPS/WSS) |
| 7880 | LiveKit signaling + API | (internal, behind Caddy) |
| 7881/tcp | LiveKit media over TCP | same |
| 7882/udp | LiveKit media over UDP (all participants share it) | same |
| 3478/udp, 30000-30100/udp | — | built-in TURN relay |

## Developer / demo options

Add `?mode=` to a meeting URL: `xchacha20` (libsodium WASM cipher), `passthrough`, `off`,
or `eavesdropper` (join without decrypting: shows what the server sees). Default is `aes-gcm`.
The **Diagnostics** button (activity icon) shows per-stream crypto statistics and exports a JSON log.

## Documentation

- **[docs/guide/project-guide.pdf](docs/guide/project-guide.pdf): the complete explanation of the project, start to finish**
- [docs/architecture.md](docs/architecture.md): architecture summary
- [docs/message-contract.md](docs/message-contract.md): main thread and worker messages
- [docs/validation.md](docs/validation.md): test procedures and measured results
- [docs/deployment.md](docs/deployment.md): college server setup
- [docs/presentation/main.tex](docs/presentation/main.tex): Beamer defense slides
