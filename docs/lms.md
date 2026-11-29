# LMS & White-Label Theme Engine Guide

This document details the Learning Management System (LMS) layer, database schema, white-label OKLCH branding engine, and LiveKit auto-attendance integration.

---

## 1. Core Stack

- **Application:** Next.js `16.4.6` (App Router, `output: "standalone"`), React `19.3`, Tailwind CSS v4, `lucide-react`
- **Database:** PostgreSQL 17 (`postgres:17-alpine`) + Drizzle ORM (`web/src/db/schema.ts`, `web/src/db/index.ts`)
- **Storage:** Persistent volume mounted at `UPLOAD_DIR` (default `/app/data/uploads`) for uploaded branding logos
- **Image Processing:** `sharp` for decoding logos and extracting perceptual OKLCH color palettes

---

## 2. White-Label Branding & Automatic OKLCH Theme Engine

Code: [`web/src/lib/branding/color-extract.ts`](../web/src/lib/branding/color-extract.ts)

### How Logo-to-Theme Extraction Works
1. When an admin uploads a PNG, SVG, or WebP logo via **`/admin/branding`** (`POST /api/admin/branding/logo`):
   - `sharp` decodes and resizes the image to `128×128` RGBA.
   - Transparent, near-white, and near-black pixels are filtered out.
   - Remaining pixels are converted and clustered in perceptual **OKLCH** color space (`l`, `c`, `h`, `salience`) to extract up to **5 candidate swatches**.
2. `generateThemePalettes(primaryHex, accentHex)` computes WCAG AA (`>= 4.5:1` contrast) Light and Dark token sets:
   - `--color-canvas`, `--color-surface`, `--color-tile`, `--color-line`, `--color-ink`, `--color-muted`
   - `--color-brand`, `--color-brand-soft`, `--color-brand-ink`, `--color-on-brand`, `--color-accent`
3. Tokens and metadata (`name`, `shortName`, `platformTitle`, `tagline`, `loginWelcome`, `supportEmail`, `footerText`, `logoUrl`) are persisted in `institute_settings` (`id = 1`).

### Zero-FOUC & Theme Persistence
- [`web/src/app/layout.tsx`](../web/src/app/layout.tsx) injects an inline pre-hydration script that reads `localStorage.getItem("lms-theme")` before first paint to prevent light/dark flash.
- [`web/src/components/theme/ThemeProvider.tsx`](../web/src/components/theme/ThemeProvider.tsx) and [`web/src/components/layout/UserMenu.tsx`](../web/src/components/layout/UserMenu.tsx) allow users to toggle `light`, `dark`, or `system`, persisting preferences to PostgreSQL via `PATCH /api/me/preferences`.

---

## 3. Authentication & Role-Based Access Control (RBAC)

Code: [`web/src/lib/auth/session.ts`](../web/src/lib/auth/session.ts), [`web/src/lib/auth/course-access.ts`](../web/src/lib/auth/course-access.ts)

- **Password Hashing:** `scrypt` with 16-byte random salt (`scrypt:<salt>:<64-byte-hex>`), verified via `crypto.timingSafeEqual`.
- **Sessions:** 32-byte random token hashed with `HMAC-SHA256(SESSION_SECRET, rawToken)` stored in PostgreSQL `sessions` (7-day expiry) and set as HTTP-only `lms_session` cookie.
- **System Roles:** `super_admin`, `admin`, `faculty`, `staff`, `student`.
- **User Statuses:** `active`, `suspended`, `graduated`, `invited`. (Only `active` users can log in or retain valid sessions.)
- **Course Roles:** `instructor`, `co_instructor`, `ta`, `student`, `auditor`. Teaching roles (`instructor`, `co_instructor`, `ta`) grant `canManage = true` for course content, grading, and attendance.

---

## 4. Database Schema Overview (`web/src/db/schema.ts`)

The schema defines **22 PostgreSQL tables** organized across 5 domains:

| Domain | Tables |
| --- | --- |
| **Institution & Branding** | `institute_settings` |
| **Academic Structure** | `departments`, `programs`, `academic_terms`, `cohorts`, `cohort_members` |
| **Identity & Security** | `users`, `sessions`, `audit_logs`, `notifications` |
| **Courses & Stream** | `courses`, `course_enrollments`, `course_topics`, `stream_posts`, `post_comments`, `course_materials` |
| **Assessments & Grading** | `gradebook_categories`, `rubrics`, `assignments`, `submissions`, `question_categories`, `questions`, `quizzes`, `quiz_attempts` |
| **Live Classes & Attendance** | `course_live_sessions`, `attendance_sessions`, `attendance_records` |

---

## 5. LMS Pages & Workflows

| Route | Description |
| --- | --- |
| `/login` | Institutional sign-in page (email or username) |
| `/dashboard` | Course cards, join-by-code modal, quick E2EE meeting launcher |
| `/calendar` | Upcoming assignment deadlines & downloadable `.ics` feed (`/api/calendar/ics`) |
| `/courses/[courseId]` | Course Stream (announcements, discussions, pinned posts, comments, Launch Live E2EE Class button) |
| `/courses/[courseId]/classwork` | Topics, course materials with external links, assignments & student submissions |
| `/courses/[courseId]/people` | Course roster & enrollment management (individual, bulk identifiers, cohort) |
| `/courses/[courseId]/grades` | Gradebook matrix, scoring, feedback, and return-to-student workflow |
| `/courses/[courseId]/attendance` | In-person & Live E2EE attendance sessions and per-student status register |
| `/admin/*` | Admin Console (`courses`, `users`, `academics`, `branding`, `security`) |

---

## 6. LiveKit Webhook Auto-Attendance

Code: [`web/src/app/api/webhooks/livekit/route.ts`](../web/src/app/api/webhooks/livekit/route.ts)

1. When faculty launch a live class via `POST /api/courses/:courseId/live`, the backend creates:
   - A LiveKit room (lecture defaults)
   - A `course_live_sessions` record (`status = "live"`)
   - A linked `attendance_sessions` record (`mode = "live_e2ee"`)
2. LiveKit sends signed webhook events (`participant_joined`, `participant_left`) to `POST /api/webhooks/livekit`.
3. The handler verifies the signature using `WebhookReceiver(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)` and upserts `attendance_records` (`joinedAt`, `leftAt`, and cumulative `durationSeconds`) for matching `users.id` identities.

---

## 7. Database Setup & Seeding

```bash
# Start PostgreSQL
docker compose up -d postgres

# Push Drizzle schema
cd web
npx drizzle-kit push --config ../drizzle/drizzle.config.ts

# Seed initial institute settings, ICT department, BTECH-ICT program, 2026-AUTUMN term, and super_admin
npx tsx src/db/seed.ts
```

> In containerized deployments (`docker compose up -d --build`), `web/entrypoint.sh` automatically runs `drizzle-kit push` and `seed.ts` on every boot.
