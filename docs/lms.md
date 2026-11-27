# DAU LMS Architecture & Implementation Guide

This document describes the Learning Management System (LMS) layer built on top of **DAU Secure Call**.

## 1. Stack & Infrastructure
- **Framework:** Next.js 16 (App Router, `output: "standalone"`), React 19, Tailwind CSS v4, `lucide-react`.
- **Database:** PostgreSQL 17 (`postgres:17-alpine` in `docker-compose.yml`) with **Drizzle ORM** (`web/src/db/schema.ts`, `web/src/db/index.ts`, `web/drizzle.config.ts`).
- **Media & Storage:** Persistent `lms_storage` Docker volume mounted at `/app/data/uploads` (`UPLOAD_DIR`).
- **Image Processing:** `sharp` for server-side logo quantization and OKLCH palette extraction.

## 2. White-Label Branding & Light/Dark Theme Engine
- **Extractor (`web/src/lib/branding/color-extract.ts`):**
  - Decodes uploaded logos via `sharp`, resizes to `128x128` RGBA, filters transparent/near-white/near-black pixels, and clusters in perceptual **OKLCH** space to extract up to 5 candidate swatches.
  - Generates WCAG AA (`>= 4.5:1` contrast) Light (`[data-theme="light"]`) and Dark (`[data-theme="dark"]`) token sets (`--color-canvas`, `--color-surface`, `--color-tile`, `--color-line`, `--color-ink`, `--color-muted`, `--color-brand`, `--color-brand-soft`, `--color-brand-ink`, `--color-on-brand`, `--color-accent`).
- **Zero-FOUC & User Menu (`web/src/app/layout.tsx`, `web/src/components/theme/ThemeProvider.tsx`, `web/src/components/layout/UserMenu.tsx`):**
  - Inline pre-hydration script reads `localStorage.getItem("lms-theme")` before first paint.
  - Users can switch **Light / Dark / System** from the User Menu, persisting to `PATCH /api/me/preferences`.

## 3. Authentication & RBAC
- **Session Management (`web/src/lib/auth/session.ts`):**
  - `scrypt` password hashing (`web/src/db/seed.ts`) and HMAC-SHA256 signed HTTP-only `lms_session` cookies backed by PostgreSQL `sessions`.
  - Roles: `super_admin`, `admin`, `faculty`, `staff`, `student`.
- **Endpoints:** `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/me/preferences`.

## 4. Routes & Features
- **Auth:** `/login`
- **LMS Shell & Dashboard:** `/dashboard` (enrolled/teaching courses + quick E2EE call link), `/calendar` + `/api/calendar/ics` (`.ics` export).
- **Courses:**
  - `/courses/[courseId]` (Stream), `/courses/[courseId]/classwork` (Topics & Materials), `/courses/[courseId]/people` (Roster), `/courses/[courseId]/grades` (Gradebook Matrix), `/courses/[courseId]/attendance` (Attendance Register).
  - APIs: `GET/POST /api/courses`, `POST /api/courses/join`, `GET/POST /api/courses/[courseId]/assignments`, `POST /api/assignments/[assignmentId]/submit`, `POST /api/assignments/[assignmentId]/grade`.
- **LiveKit Auto-Attendance:** `POST /api/webhooks/livekit` verifies LiveKit webhooks with `WebhookReceiver` and records `joined_at`, `left_at`, and `duration_seconds` in `attendance_records`.
- **Admin Console:**
  - `/admin/branding` (`GET/PATCH /api/admin/branding`, `POST /api/admin/branding/logo`)
  - `/admin/users` (`GET/POST /api/admin/users`, `POST /api/admin/users/import` for CSV bulk import)
  - `/admin/academics` (`GET/POST /api/admin/academics` for Departments, Programs, Terms, Cohorts)
  - `/admin/security` (Audit Logs viewer)

## 5. Database Setup & Seeding
```bash
docker compose up -d postgres
cd web
npx drizzle-kit push
npx tsx src/db/seed.ts
```
Default seeded super-admin: `admin@dau.ac.in` / `Admin@12345` (configurable via `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`).
