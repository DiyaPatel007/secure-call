# DAU LMS & Secure Call

**A self-hosted, white-label Learning Management System (LMS) and end-to-end encrypted (E2EE) live video conferencing platform — built for universities, colleges, and privacy-first institutions.**

DAU LMS & Secure Call combines a modern daily teaching workflow (course streams, classwork, assignments, weighted gradebook, attendance tracking, and `.ics` calendar feeds) with a high-scale, zero-knowledge LiveKit video classroom where **audio, video, and in-meeting chat are encrypted end-to-end in the browser before ever reaching the media server**.

---

## Key Capabilities

### 1. Zero-Knowledge End-to-End Encrypted (E2EE) Video & Audio
- **Client-Side Frame Encryption:** Every encoded VP8 video frame and Opus audio frame is intercepted in a dedicated Web Worker (`RTCRtpScriptTransform`) and encrypted with **AES-256-GCM** (WebCrypto hardware-accelerated) or **XChaCha20-Poly1305** (libsodium WebAssembly) before leaving the browser.
- **Out-of-Band Key Exchange:** Meeting secrets are generated in the host's browser and shared via the URL `#fragment` (`#key=...`). Browsers never transmit URL fragments to servers, keeping both the web backend and the LiveKit SFU completely blind to media and chat keys.
- **12-Digit Safety Code:** Participants verify session integrity via a SHA-256-derived 12-digit safety code.
- **Encrypted In-Call Chat:** Chat messages are encrypted with an HKDF-derived AES-256-GCM key over LiveKit's data channel.
- **Built for Large Lectures (300–400+ Participants):** Pagination-based gallery (4–16 tiles per page), presenter layout, viewport-only video subscription (`autoSubscribe: false` + `setVisible`), VP8 simulcast, dynacast, and single-port UDP multiplexing (`7882/udp`).

### 2. Full-Featured Learning Management System (LMS)
- **Course Workspace:** Course Stream (announcements, pinned posts, discussions, comments), Classwork (topics, materials, assignments with `file_upload`, `rich_text`, `url`, `code_snippet`, `in_person`, or `mixed` modes), Roster, Gradebook Matrix, and Attendance Register.
- **Live Classes (key-safe):** Faculty start E2EE live lectures from a course. The meeting key is created and kept in the teacher's browser and the student link is shared outside the LMS (class group, college e-mail); the server rejects any post, comment, assignment or submission that contains a meeting key, so keys never reach the database.
- **Automatic Attendance:** signed-in students who join a course's live class are marked present (or late after 10 minutes) with their time in class, from LiveKit's signed webhooks; guests and people in the waiting room are not counted. Manual registers for in-person classes.
- **Calendar & Notifications:** Integrated LMS calendar with downloadable `.ics` feeds (`GET /api/calendar/ics`) and in-app notifications for enrollments, announcements, assignments, quizzes, and grades.
- **File Uploads:** lecture material and assignment files from teachers, submission files from students (type whitelist, size limit, students see only their own work).
- **Quizzes & Tests:** multiple-choice and true/false, time limit, attempts, autosave, automatic marking, answers revealed only when fair, best score in the gradebook, results CSV.
- **Personal Notes:** a private notebook per user, linked to courses.
- **Progress & Badges:** points, levels, streaks, badges and a class leaderboard, worked out from work handed in on time, quizzes and attendance.
- **Teacher Analytics:** per-course hand-in, quiz and attendance rates, per-assignment and per-quiz results, and a list of students who may need help (missing work, attendance below 75 %, low scores), with CSV download.

### 3. College Look (ERP-Consistent Interface)
- **Matches the college ERP:** official DAU logos, charcoal menu bar, coral-red accent, Montserrat typeface, near-square components, campus photo on the login page (`web/public/login-bg.jpg`).
- **Light and dark modes** with a single toggle; light is the default. The theme is applied before the page paints (no flash).
- **Branding page:** the Admin Console can upload a logo and extract an OKLCH palette with `sharp`; the palette is saved, but the interface currently uses the ERP colours defined in `web/src/app/globals.css` (applying saved palettes automatically is future work).

### 4. Institutional Admin Console & RBAC
- **Role-Based Access Control:** `super_admin`, `admin`, `faculty`, `staff`, and `student` system roles, plus per-course roles (`instructor`, `co_instructor`, `ta`, `student`, `auditor`).
- **Bulk Operations:** CSV user import (`POST /api/admin/users/import`), cohort-based course enrollment, and single/batch user provisioning.
- **Security & Audit Logs:** sign-ins, failed sign-ins, password changes and administrative actions with who, when and IP address (`/admin/security`).

### 5. Recording (Meetings & Lectures)
- The **host's browser** records (the server only sees ciphertext): screen share + speaker or camera grid on a 1280×720 canvas, all audio mixed, WebM (VP8/Opus), uploaded every 10 s; the server joins the pieces and makes them seekable with `ffmpeg -c copy`.
- Everyone sees a **Recording** indicator. Course recordings are visible to enrolled members; meeting recordings to the recorder; admins see all.
- **Storage:** server disk now, any **S3-compatible** cloud later by setting `STORAGE_DRIVER=s3` (no code change). Details: [docs/recordings.md](docs/recordings.md).
- Saved recordings are **not** end-to-end encrypted (stored behind LMS logins); the live meeting is.

### 6. Account Security
- No public sign-up: admins create accounts (single or CSV). Every new user gets an **individual one-time password** and must choose their own password at first sign-in (`/change-password`); admins can reset forgotten passwords.
- Passwords hashed with scrypt; HTTP-only session cookies stored as HMAC hashes; only staff can create meetings; production refuses to start with public development secrets.

---

## Quick Start (Docker Compose — Recommended)

Start the full stack (**LiveKit SFU**, **PostgreSQL 17**, and the **Next.js 16** standalone web app with automatic database migrations and seeding):

```bash
docker compose up -d --build
```

> **Note:** If you previously ran LiveKit standalone from `infra/`, stop it first (`docker compose -f infra/docker-compose.yml down`) so port `7880` is available.

Once running:
- **LMS Login:** `http://localhost:3000/login`
  - **Local dev Super Admin:** `admin@dau.ac.in` / `Admin@12345`. This dev password works only locally (the root `docker-compose.yml` sets `ALLOW_DEV_SECRETS=true`); in production the app refuses it and you must set `SEED_ADMIN_PASSWORD` (see [docs/deployment.md](docs/deployment.md)).
- **Instant E2EE Meeting / Lecture:** `http://localhost:3000` (sign in as faculty, staff or admin to create one; anyone with the invite link can join without an account)
- **Admin Console:** `http://localhost:3000/admin/courses` *(requires `admin` or `super_admin` login)*

To stop the stack:
```bash
docker compose down
```

---

## Local Development (Without Docker for `web`)

**Prerequisites:** Docker Desktop, Node.js 20.6+ (or Node 24), and a browser supporting `RTCRtpScriptTransform` (Chrome 141+, Firefox 117+, or Safari 15.4+).

1. **Start infrastructure (LiveKit + PostgreSQL):**
   ```bash
   docker compose up -d livekit postgres
   ```
   *(Or start LiveKit alone from `infra/` via `docker compose -f infra/docker-compose.yml up -d` if running your own local Postgres.)*

2. **Configure environment & install dependencies:**
   ```bash
   cd web
   cp .env.example .env.local
   npm install
   ```
   Ensure `DATABASE_URL` and `SESSION_SECRET` are set in `web/.env.local` (default local Postgres URL: `postgresql://lms:lms_dev_password@localhost:5432/dau_lms`).

3. **Push database schema & seed initial data:**
   ```bash
   npm run db:push
   npm run db:seed
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

> **Testing without a webcam:** Append `?test=1` to any meeting URL (e.g., `http://localhost:3000/m/abc-defg-hij?test=1#key=...`) to generate a synthetic 640×360 test-pattern video stream.
> **Cipher & Inspection Modes:** Append `?mode=aes-gcm` (default), `?mode=xchacha20`, `?mode=passthrough`, `?mode=off`, or `?mode=eavesdropper` to verify that the SFU only sees unreadable ciphertext.

---

## Meeting & Lecture Defaults

| Setting | Meeting (Committee / General) | Lecture / Class |
| --- | --- | --- |
| **Waiting Room** | Off by default | On by default |
| **Screen Sharing** | Everyone | Host only |
| **Participant Camera on Join** | On | Off |
| **Participant Mic on Join** | Off | Off |

Hosts can dynamically toggle the waiting room, screen-sharing permissions, mute individuals or all participants, admit/deny/remove attendees, lower raised hands, and end the session from the **People** panel.

---

## Architecture & Repository Layout

```
secure-call/
├── docker-compose.yml          # Full-stack local/dev Compose (LiveKit + PostgreSQL 17 + Web)
├── package.json                # Shortcut scripts (npm run dev/build/start run them in web/)
├── drizzle/                    # Drizzle Kit config used by the Docker image (tables come from web/src/db/schema.ts)
├── infra/                      # Production & dev infra (Caddy HTTPS, LiveKit, TURN, Compose)
├── docs/                       # Complete product, admin, API, and architecture documentation
│   ├── README.md               # Documentation index
│   ├── recordings.md           # Recording design, permissions, local/S3 storage
│   ├── report/                 # IEEE-format project report (report.tex, report.pdf, figures/)
│   ├── ADMIN_MANUAL.md         # Quick-Access Admin & Operations Manual
│   ├── architecture.md         # Two-plane architecture, E2EE + SFU + LMS & threat model
│   ├── diagrams/               # Architecture, 5 flow diagrams and ER diagram (SVG + PNG)
│   ├── lms.md                  # LMS features, roles, DB schema, live classes, recordings
│   ├── deployment.md           # Production deployment, Caddy, TURN & capacity guide
│   ├── message-contract.md     # Main thread <-> E2EE Web Worker protocol
│   ├── validation.md           # Functional, security, performance & 300-user load tests
│   └── api/README.md           # Full REST API reference
└── web/                        # Next.js 16 + React 19 + TypeScript application
    ├── Dockerfile              # Multi-stage Node 24 Alpine standalone image
    ├── entrypoint.sh           # Auto-runs Drizzle schema push & seed on container boot
    └── src/
        ├── app/                # App Router pages (/, /login, /dashboard, /courses/*, /admin/*, /m/*)
        │   └── api/            # Node.js REST API routes & LiveKit webhook handler
        ├── components/         # UI components (Admin, LMS, Meeting, Layout, Theme)
        ├── crypto/             # Zero-dependency E2EE Web Worker, ciphers, frame format & keys
        ├── db/                 # Drizzle ORM schema (31 tables), pool & seed script
        ├── hooks/              # useMeeting (LiveKit + E2EE), useRecorder (in-browser recording), performance monitor
        ├── lib/                # Session auth, passwords, course RBAC, audit log, storage (disk/S3), recordings, quizzes, gamification, analytics, live attendance
        └── server/             # Server-only LiveKit room/token/host-key utilities
```

---

## Network Ports

| Port | Protocol | Development | Production |
| --- | --- | --- | --- |
| `3000` | TCP | Next.js Web App & API | Internal (behind Caddy) |
| `5432` | TCP | PostgreSQL 17 | Internal |
| `80` / `443` | TCP | — | Caddy HTTPS / WSS (`/` + `/rtc` + `/twirp`) |
| `7880` | TCP | LiveKit Signaling & API | Internal (behind Caddy) |
| `7881` | TCP | LiveKit Media (TCP fallback) | LiveKit Media (TCP fallback) |
| `7882` | UDP | LiveKit Media (Multiplexed) | LiveKit Media (Multiplexed) |
| `3478` | UDP | — | Built-in TURN Server |
| `30000–30100` | UDP | — | Built-in TURN Media Relay Range |

---

## Future Work

Left for the next team (not built): an **AI assistant** (summaries of notes and material, AI-drafted quizzes),
**recommendations** from a student's results, **Gmail / e-mail** notices and **deadline reminders**, **live polls
and Q&A** in classes, and a **course discussion forum**. Details: [docs/lms.md](docs/lms.md#15-future-work) and the report.

---

## Documentation Hub

| Document | Audience | Description |
| --- | --- | --- |
| **[Project Report (IEEE format)](docs/report/report.pdf)** | Examiners & Readers | 16-page IEEE-style report: architecture, flows, implementation, testing, screenshots, future work |
| **[Recording Meetings & Lectures](docs/recordings.md)** | Everyone | How recording works with E2EE, who can watch, local vs. S3 cloud storage settings |
| **[Admin Quick-Access Manual](docs/ADMIN_MANUAL.md)** | Site Administrators & IT | Step-by-step guide to controlling users, courses, branding, academics, and security logs |
| **[System Architecture](docs/architecture.md)** | Engineers & Security Auditors | Deep dive into `RTCRtpScriptTransform`, frame format, PBKDF2/HKDF, Chrome timing pitfall, and threat model |
| **[LMS Guide](docs/lms.md)** | Engineers & Product Owners | Database schema, roles, live classes, recordings, notifications, account security |
| **[REST API Reference](docs/api/README.md)** | Integrators & Developers | Endpoints for Auth, Admin, Courses, Assignments, Attendance, Meetings, Recordings and Notifications |
| **[Production Deployment Guide](docs/deployment.md)** | DevOps & SysAdmins | Single-server HTTPS deployment with Caddy, LiveKit, TURN, firewall rules, and 300+ user sizing |
| **[Worker Message Contract](docs/message-contract.md)** | Frontend / Crypto Engineers | Type-safe message passing between the main thread and `e2ee.worker.ts` |
| **[Validation & Benchmarks](docs/validation.md)** | Evaluators & QA | All tests: calls, encryption, speed, 300-user load test, recording, S3, LMS access control |
| **[Web App Developer README](web/README.md)** | Frontend / Backend Devs | Local setup, Next.js build details, and developer scripts |

---

## Core Engineering Team

- **Diya Patel** — Infrastructure & Signaling (LiveKit, TURN, Caddy, Docker, Node.js API)
- **Shreyash Dutta** — Frontend & Meeting Experience (Next.js App Router, LMS & Call UI)
- **Yug Tejani** — Cryptography & Parallel Pipeline (`RTCRtpScriptTransform`, Web Worker, AES-GCM / XChaCha20 WASM, Key Exchange)
