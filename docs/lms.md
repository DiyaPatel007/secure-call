# LMS Guide

This document describes the Learning Management System (LMS) layer: stack, accounts and roles, database
schema, pages, live classes, recordings, notifications, attendance and the interface theme.

---

## 1. Core Stack

- **Application:** Next.js `16.4.6` (App Router, `output: "standalone"`), React `19.3`, Tailwind CSS v4, `lucide-react`
- **Database:** PostgreSQL 17 (`postgres:17-alpine`) + Drizzle ORM (`web/src/db/schema.ts`, `web/src/db/index.ts`)
- **Files:** one Docker volume mounted at `/app/data`: uploaded logos in `UPLOAD_DIR` (`/app/data/uploads`) and
  recordings in `STORAGE_DIR` (`/app/data/storage`), or an S3 bucket for recordings (`STORAGE_DRIVER=s3`)
- **Image processing:** `sharp` (logo palette extraction)

---

## 2. Accounts, Authentication & Roles

Code: [`web/src/lib/auth/session.ts`](../web/src/lib/auth/session.ts), [`web/src/lib/auth/password.ts`](../web/src/lib/auth/password.ts),
[`web/src/lib/auth/course-access.ts`](../web/src/lib/auth/course-access.ts)

- **No public sign-up.** Administrators create accounts one by one or by CSV import (`/admin/users`).
- **One-time passwords.** Every created or imported user gets an individual random one-time password
  (12 characters, about 69 bits), shown to the admin once with a CSV download. The user must choose their
  own password at first sign-in (`/change-password`, at least 10 characters, not containing their name or
  username). Admins can **reset** a forgotten password (new one-time password, all sessions signed out); only a
  super admin can create or reset a super admin.
- **Password hashing:** `scrypt` with a 16-byte random salt (`scrypt:<salt>:<64-byte-hex>`), verified with `crypto.timingSafeEqual`.
- **Sessions:** 32-byte random token, stored only as `HMAC-SHA256(SESSION_SECRET, token)` in `sessions` (7-day expiry), sent as the HTTP-only `lms_session` cookie. Changing a password signs out the user's other sessions.
- **System roles:** `super_admin`, `admin`, `faculty`, `staff`, `student`. Only non-students can create meetings or record.
- **User statuses:** `active`, `suspended`, `graduated`, `invited` (only `active` users can sign in).
- **Course roles:** `instructor`, `co_instructor`, `ta`, `student`, `auditor`. Teaching roles grant `canManage` (content, grading, attendance, live classes).
- **Audit log:** sign-ins, failed sign-ins, password changes/resets, user creation/import, branding, academics, course and enrolment changes, meeting creation and recording start/stop/delete are written to `audit_logs` and shown at `/admin/security`.

---

## 3. Database Schema (`web/src/db/schema.ts`)

**28 PostgreSQL tables:**

| Domain | Tables |
| --- | --- |
| **Institution & Branding** | `institute_settings` |
| **Academic Structure** | `departments`, `programs`, `academic_terms`, `cohorts`, `cohort_members` |
| **Identity & Security** | `users` (incl. `must_change_password`), `sessions`, `audit_logs`, `notifications` |
| **Courses & Stream** | `courses`, `course_enrollments`, `course_topics`, `stream_posts`, `post_comments`, `course_materials` |
| **Assessments & Grading** | `gradebook_categories`, `rubrics`, `assignments`, `submissions`, `question_categories`, `questions`, `quizzes`, `quiz_attempts` |
| **Live Classes & Attendance** | `course_live_sessions`, `attendance_sessions`, `attendance_records` |
| **Recordings** | `recordings` (status, storage key, size, duration, course, recorder) |

---

## 4. Pages

| Route | Description |
| --- | --- |
| `/login` | Sign-in (email or username), ERP-style layout with the campus photo |
| `/change-password` | Choose a new password (forced after a one-time password) |
| `/dashboard` | Course cards, join-by-code, create course (faculty/admin) |
| `/calendar` | Upcoming deadlines and `.ics` export (`/api/calendar/ics`) |
| `/recordings`, `/recordings/[id]` | Recordings you may watch; player with seeking and download |
| `/courses/[courseId]` | Stream: announcements, comments, live-class panel |
| `/courses/[courseId]/classwork` | Topics, materials, assignments, submissions and grading |
| `/courses/[courseId]/people` | Roster and enrolment (individual, bulk identifiers, cohort) |
| `/courses/[courseId]/grades` | Gradebook (scores above an assignment's maximum are rejected) |
| `/courses/[courseId]/attendance` | Attendance sessions and register; live class panel |
| `/courses/[courseId]/recordings` | Recordings of this course's live classes |
| `/admin/*` | Admin Console: courses, users, academics, branding, security log |
| `/` and `/m/[room]` | Quick meetings (staff create; anyone with the invite link joins) |

---

## 5. Live Classes Without Leaking the Key

Code: [`web/src/components/lms/LiveClassLinks.tsx`](../web/src/components/lms/LiveClassLinks.tsx), [`web/src/lib/meeting-key-guard.ts`](../web/src/lib/meeting-key-guard.ts)

1. A teacher clicks **Start live class** (`POST /api/courses/:courseId/live`). The server creates the LiveKit
   room, a `course_live_sessions` row and a linked `attendance_sessions` row. It never sees the key.
2. The teacher's browser generates the meeting secret and keeps it in its own storage (so reloading the course
   page still works). The course page shows the room code only.
3. The teacher uses **Copy student link** and shares it **outside the LMS** (class group, college e-mail).
   **Copy host link** opens the class on another device. Students can also open the room and paste the link.
4. Safety net: every API that stores text (stream posts and edits, comments, assignment instructions,
   materials, submissions) rejects content containing a meeting key (`#key=…`) with an explanation.

Why: posting the invite link in the course would store every class key in the database and silently defeat
end-to-end encryption.

---

## 6. Recordings

See **[recordings.md](recordings.md)** for the full design. In short: the host's browser records and uploads
10-second pieces; the server joins them with `ffmpeg -c copy`; files are stored on disk or S3. Course
recordings are visible to enrolled members (and admins), meeting recordings to the recorder (and admins);
the recorder, course teachers and admins can delete. Course members get a notification when a recording is ready.

---

## 7. Notifications

`notifications` rows are created for enrolment, new announcements, new assignments, grades and ready
recordings. The bell in the header (`components/layout/NotificationBell.tsx`) shows the unread count,
refreshes every minute, lists the 20 newest (`GET /api/notifications`) and marks them read when opened
(`PATCH /api/notifications`).

---

## 8. Attendance

- **Manual:** teachers create sessions and mark present / late / absent / excused.
- **Automatic (not yet active):** `POST /api/webhooks/livekit` verifies LiveKit's signed webhooks and is meant
  to upsert `attendance_records` (`joinedAt`, `leftAt`, `durationSeconds`). Two steps remain: configure
  LiveKit's `webhook` section on the server, and make meeting tokens for signed-in course members use their
  **user id as the LiveKit identity** (today `/api/token` issues random `p_…`/`host_…` identities, which the
  handler cannot match to students).

---

## 9. Interface Theme

- The interface follows the college ERP: official logos (`web/public/dau-logo*.png`, `dau-mark.png`), charcoal
  menu bar, coral-red accent (`#dc5050`), Montserrat (bundled by `next/font`), near-square corners, campus photo
  on the login page. Tokens live in [`web/src/app/globals.css`](../web/src/app/globals.css); light is the default,
  dark is available from a single toggle.
- The theme is applied before first paint by an inline script in [`app/layout.tsx`](../web/src/app/layout.tsx)
  (no flash); the choice is stored in `localStorage` and synced to the user's profile (`PATCH /api/me/preferences`).
- **Branding page:** `/admin/branding` can upload a logo; `sharp` extracts colours in OKLCH space and generates
  WCAG-AA light/dark palettes ([`lib/branding/color-extract.ts`](../web/src/lib/branding/color-extract.ts)) into
  `institute_settings`. These saved palettes are **not yet applied** to the interface; doing so is future work.

---

## 10. Database Setup & Seeding

```bash
docker compose up -d postgres   # from the repository root
cd web
npm run db:push                 # create/update tables from src/db/schema.ts
npm run db:seed                 # institute settings, ICT department, BTECH-ICT, 2026-AUTUMN term, first super admin
```

In Docker, `web/entrypoint.sh` runs the schema push and seed on every start (the super admin is created only once).
