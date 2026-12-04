# DAU LMS & Secure Call — Web Application (`web/`)

Next.js 16 (App Router) frontend, REST API backend, PostgreSQL/Drizzle data layer, and Web Worker E2EE engine for **DAU LMS & Secure Call**.

---

## Tech Stack

- **Framework:** Next.js `16.4.6` (`output: "standalone"`, Turbopack, React `19.3.0`)
- **Styling:** Tailwind CSS v4, ERP-consistent design tokens (`src/app/globals.css`), Montserrat via `next/font`, `lucide-react` icons
- **Database:** PostgreSQL 17 via `pg` + `drizzle-orm` (`src/db/schema.ts`)
- **Video & E2EE:** `livekit-client` `2.25.0`, `livekit-server-sdk` `2.20.1`, `libsodium-wrappers` `0.8.4` (WASM)
- **Image Processing:** `sharp` `0.35.5` (logo palette extraction on the branding page)
- **Recording storage:** local disk or S3-compatible bucket (`@aws-sdk/client-s3`); `ffmpeg` (installed in the Docker image) joins recording pieces
- **Validation:** `zod` `4.6.7`

---

## Directory Structure

```
web/src/
├── app/
│   ├── (auth)/login/           # Institutional login page (campus photo)
│   ├── (auth)/change-password/ # Forced password change after a one-time password
│   ├── (lms)/                  # Authenticated LMS routes (wrapped in AppShell)
│   │   ├── admin/              # Admin Console: courses, users, academics, branding, security
│   │   ├── calendar/           # Upcoming assignment deadlines & .ics export
│   │   ├── courses/[courseId]/ # Stream, Classwork, Quizzes, People, Grades, Attendance, Recordings, Progress, Analytics
│   │   ├── notes/              # Personal notes
│   │   ├── recordings/         # Recordings list and player
│   │   └── dashboard/          # Enrolled & teaching courses dashboard
│   ├── m/[room]/               # E2EE Meeting / Lecture room page
│   ├── api/                    # Node.js REST API route handlers & LiveKit webhooks
│   ├── globals.css             # ERP light/dark design tokens
│   ├── layout.tsx              # Root layout with zero-FOUC theme script
│   └── page.tsx                # Instant E2EE Meeting / Lecture launcher
├── components/
│   ├── admin/                  # CoursesAdminManager, UsersDirectory, BrandingStudio
│   ├── auth/                   # LoginForm, ChangePasswordForm, PasswordInput (show/hide)
│   ├── layout/                 # AppShell, NavLinks, NotificationBell, UserMenu
│   ├── lms/                    # DashboardClient, Course*Client views, LiveClassLinks, FileAttachments
│   ├── quizzes/                # QuizList, QuizEditor, QuizView (take, review, results)
│   ├── notes/                  # NotesClient
│   ├── recordings/             # RecordingsList
│   ├── meeting/                # MeetingRoom, PreJoin, CallView, Tile, ControlBar, Panels
│   ├── theme/                  # ThemeProvider & ThemeToggle
│   ├── Logo.tsx                # Official DAU logo (colour / white)
│   └── Diagnostics.tsx         # Real-time E2EE per-stream stats & JSON log exporter
├── crypto/                     # Zero-UI E2EE pipeline (Web Worker, ciphers, frame format, keys)
├── db/                         # Drizzle schema (31 tables), connection pool, seed script
├── hooks/                      # useMeeting (LiveKit + E2EE), useRecorder (in-browser recording), useMainThreadMonitor
├── lib/                        # Session/password auth, course RBAC, audit log, meeting-key guard, storage (disk/S3), recordings,
│                               # files (upload rules), quizzes, gamification (points/badges), analytics,
│                               # live-attendance (webhook → attendance records), colour extractor
└── server/                     # Server-only LiveKit RoomServiceClient & token helpers
```

---

## Local Development

### 1. Environment Variables
Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

| Variable | Description | Default / Dev Value |
| --- | --- | --- |
| `LIVEKIT_API_KEY` | LiveKit API key (must match `infra/livekit.yaml`) | `devkey` |
| `LIVEKIT_API_SECRET` | LiveKit API secret | `dev-only-secret-change-me-before-deploying-0001` |
| `LIVEKIT_API_URL` | Server-to-LiveKit URL (`http://livekit:7880` in Docker) | `http://localhost:7880` |
| `LIVEKIT_PUBLIC_URL` | Browser WebSocket URL (leave **empty** in prod behind Caddy) | `ws://localhost:7880` |
| `HOST_KEY_SECRET` | HMAC-SHA256 secret for signing host keys | `dev-only-host-key-secret-change-me` |
| `MAX_PARTICIPANTS` | Maximum participants per room | `400` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://lms:lms_dev_password@localhost:5432/dau_lms` |
| `SESSION_SECRET` | HMAC-SHA256 secret for signing `lms_session` tokens | `dev-only-session-secret-change-me-in-prod` |
| `UPLOAD_DIR` | Directory for uploaded branding assets | `./data/uploads` locally, `/app/data/uploads` in Docker |
| `STORAGE_DRIVER` | Where recordings are kept: `local` (disk) or `s3` | `local` |
| `STORAGE_DIR` | Recording directory when `local` | `./data/storage` locally, `/app/data/storage` in Docker |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | S3-compatible bucket settings when `s3` (see `docs/recordings.md`) | unset |
| `RECORDING_MAX_MB` | Maximum size of one recording | `4096` |
| `UPLOAD_MAX_MB` | Maximum size of one course file upload | `25` |
| `SEED_ADMIN_EMAIL` | Optional override for initial super-admin email | `admin@dau.ac.in` |
| `SEED_ADMIN_PASSWORD` | Initial super-admin password (required in production: 12+ characters, not the dev default) | `Admin@12345` (dev only) |

### 2. Install, Push Schema & Seed
Make sure PostgreSQL and LiveKit are running (e.g., `docker compose up -d livekit postgres` from the repo root):

```bash
npm install
npm run db:push   # create/update tables from src/db/schema.ts
npm run db:seed   # institute settings, sample term, first super admin (reads .env.local)
```

### 3. Run Dev Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). Outside Docker, install `ffmpeg` on the PATH so recordings become seekable (without it they still save, but players cannot seek); the Docker image includes it.

---

## Scripts

- `npm run dev` — Start Next.js development server
- `npm run build` — Build standalone production bundle
- `npm run start` — Run Next.js production server
- `npm run lint` — Run ESLint (`eslint-config-next`)
- `npm run db:push` — Create or update database tables to match `src/db/schema.ts`
- `npm run db:seed` — Seed institute settings and the first super admin (skipped if one exists)

---

## Containerization

`web/Dockerfile` builds a `node:24-alpine` image (build context: the repository root) using Next.js `output: "standalone"`. Database tools (`drizzle-kit`, `tsx`) are installed at build time, so the container needs no internet access to start. On startup, `web/entrypoint.sh` checks that `SESSION_SECRET` is not a dev value (unless `ALLOW_DEV_SECRETS=true`), runs `drizzle-kit push` and `src/db/seed.ts`, then starts `node server.js` on port `3000` as the unprivileged `node` user.

From the repository root:
```bash
docker compose up -d --build
```
