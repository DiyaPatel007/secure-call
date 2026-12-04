# LMS Guide

This document describes the Learning Management System (LMS) layer: stack, accounts and roles, database
schema, pages, file uploads, quizzes, personal notes, progress and badges, teacher analytics, live classes,
recordings, notifications, automatic attendance, the interface theme and future work.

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

**31 PostgreSQL tables:**

| Domain | Tables |
| --- | --- |
| **Institution & Branding** | `institute_settings` |
| **Academic Structure** | `departments`, `programs`, `academic_terms`, `cohorts`, `cohort_members` |
| **Identity & Security** | `users` (incl. `must_change_password`), `sessions`, `audit_logs`, `notifications` |
| **Courses & Stream** | `courses`, `course_enrollments`, `course_topics`, `stream_posts`, `post_comments`, `course_materials`, `course_files` |
| **Assessments & Grading** | `gradebook_categories`, `rubrics`, `assignments`, `submissions`, `question_categories`, `questions`, `quizzes` (draft/published), `quiz_questions`, `quiz_attempts` |
| **Personal** | `notes` (private to their owner, optional course link) |
| **Live Classes & Attendance** | `course_live_sessions`, `attendance_sessions`, `attendance_records` (one per student and class: `joined_at`, `left_at`, `duration_seconds`) |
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
| `/notes` | Personal notes: autosaving editor, filter by course |
| `/courses/[courseId]` | Stream: announcements, comments, live-class panel |
| `/courses/[courseId]/classwork` | Topics, materials, assignments with attached files, submissions (with files) and grading |
| `/courses/[courseId]/quizzes` | Quiz list; `/new`, `/[quizId]` (take or review; teacher results + CSV), `/[quizId]/edit` |
| `/courses/[courseId]/people` | Roster and enrolment (individual, bulk identifiers, cohort) |
| `/courses/[courseId]/grades` | Gradebook (scores above an assignment's maximum are rejected); published quizzes appear as read-only columns with each student's best score |
| `/courses/[courseId]/attendance` | Attendance sessions and register (live classes fill it automatically, with time in class); live class panel |
| `/courses/[courseId]/recordings` | Recordings of this course's live classes |
| `/courses/[courseId]/progress` | Students: points, level, rank, streak, leaderboard and badges. Teachers: the whole class |
| `/courses/[courseId]/analytics` | Teachers only: class summary, students who may need help, per-assignment, per-quiz and per-class tables, CSV |
| `/admin/*` | Admin Console: courses, users, academics, branding, security log |
| `/` and `/m/[room]` | Quick meetings (staff create; anyone with the invite link joins) |

---

## 5. File Uploads

Code: [`web/src/lib/files.ts`](../web/src/lib/files.ts), `app/api/courses/[courseId]/files`, `app/api/files/[fileId]`,
[`components/lms/FileAttachments.tsx`](../web/src/components/lms/FileAttachments.tsx)

- Teachers attach files to **materials** and **assignments**; students attach files to their **submission**
  (until it is returned). Files are stored through the same storage layer as recordings (disk or S3) under
  `files/<courseId>/<fileId>`; metadata is in `course_files`.
- **Allowed types** (by extension): PDF, Word, PowerPoint, Excel, odt, txt, md, csv, PNG/JPEG,
  zip, Jupyter notebooks and source files (c, cpp, h, java, py, js, ts). HTML and SVG are refused because they could run
  scripts. Size limit `UPLOAD_MAX_MB` (default 25).
- **Downloads** are sent with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`; only
  PDF and PNG/JPEG open in the browser, everything else downloads.
- **Privacy:** a student can only see their own submission files; teachers see everyone's. Deleting a material,
  assignment or course also deletes its stored files.

---

## 6. Quizzes and Tests

Code: [`web/src/lib/quizzes.ts`](../web/src/lib/quizzes.ts), `app/api/courses/[courseId]/quizzes`,
`app/api/quizzes/[quizId]`, `app/api/quiz-attempts/[attemptId]`, `components/quizzes/`

- Question types: **multiple choice** (2 to 6 options, one correct) and **true / false**, each with its own points.
- Settings: optional time limit, number of attempts, due date. Quizzes start as a **draft** that students cannot
  see; publishing notifies enrolled students.
- **Taking a quiz:** questions (without answers) are sent only when an attempt starts. Answers autosave; the
  timer submits automatically, and the server marks the attempt finished if the time limit plus one minute
  has passed. Marking is automatic.
- **Correct answers** are shown to a student only when they have no attempts left or the due date has passed.
- Questions cannot be changed once someone has attempted the quiz (settings still can).
- The **best attempt** counts. It appears in the gradebook as a read-only column; teachers see a results table
  with a CSV download.

---

## 7. Personal Notes

`/notes` is a private notebook for every user (`notes` table; only the owner can read it, enforced in every
route). Notes can be linked to a course and autosave a second after typing stops. Like every other stored text, a note containing a meeting key is refused.

---

## 8. Teacher Analytics

Code: [`web/src/lib/analytics.ts`](../web/src/lib/analytics.ts), `app/(lms)/courses/[courseId]/analytics/page.tsx`

The **Analytics** tab is shown only to a course's teachers (students who open the address are sent to their
own Progress page). Everything is computed when the page opens from data the LMS already has:

| Part | Shows |
| --- | --- |
| **Summary cards** | Students, work handed in, handed in on time, average grade, quiz average, attendance |
| **Students who may need help** | Students matching a rule below, with the reasons |
| **Students table** | Per student: handed in, on time, missing, average grade, quiz average, attendance |
| **Assignments** | Handed in, late, missing, graded and average score for each assignment |
| **Quizzes** | Students who attempted, average best score and the question most students got wrong |
| **Classes** | Present, late, absent, not marked and average minutes in class (live classes) |

A student is flagged when they have **missed 2 or more past-due assignments**, their **attendance is below
75 %**, or their **average grade or quiz score is below 40 %** (`RISK_RULES`). The students table can be
downloaded as CSV.

---

## 9. Progress, Points and Badges

Code: [`web/src/lib/gamification.ts`](../web/src/lib/gamification.ts)

Worked out on the fly from what students already do (nothing extra stored, nothing awarded by hand):

| Activity | Points |
| --- | --- |
| Assignment handed in on time / late | +10 / +4, plus up to +5 for the grade |
| Quiz finished | +5, plus up to +10 for the best score |
| Class attended / late | +5 / +2 |

A new **level** every 50 points; a **streak** counts past-due assignments handed in on time in a row. **Badges:**
First steps, Punctual (5 on time), Quiz ace (full marks), Regular (5 classes), All-rounder (assignment + quiz +
class), On fire (streak of 3). Students see a leaderboard with first name and initial only; teachers see the
full class table.

---

## 10. Live Classes Without Leaking the Key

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

## 11. Recordings

See **[recordings.md](recordings.md)** for the full design. In short: the host's browser records and uploads
10-second pieces; the server joins them with `ffmpeg -c copy`; files are stored on disk or S3. Course
recordings are visible to enrolled members (and admins), meeting recordings to the recorder (and admins);
the recorder, course teachers and admins can delete. Course members get a notification when a recording is ready.

---

## 12. Notifications

`notifications` rows are created for enrolment, new announcements, new assignments, published quizzes, grades and
ready recordings. The bell in the header (`components/layout/NotificationBell.tsx`) shows the unread count,
refreshes every minute, lists the 20 newest (`GET /api/notifications`) and marks them read when opened
(`PATCH /api/notifications`).

---

## 13. Attendance

Code: [`web/src/lib/live-attendance.ts`](../web/src/lib/live-attendance.ts), `app/api/webhooks/livekit/route.ts`, `app/api/token/route.ts`

- **Manual:** teachers create sessions and mark present / late / absent / excused (in-person classes, or to
  correct a live class).
- **Automatic for live classes:**
  1. When a signed-in student who is enrolled in the course asks for a meeting token while the class is live,
     `/api/token` gives them the LiveKit identity `u_<userId>`. Everyone else (guests, people from other
     courses) gets a random `p_…`/`host_…` identity and is never counted.
  2. LiveKit sends **signed webhooks** (a JWT signed with the API secret that includes a hash of the body) to
     `POST /api/webhooks/livekit`; unsigned or altered requests are refused with `401`.
  3. `participant_joined` creates the student's record: **present** if they join within **10 minutes** of the
     start, otherwise **late**. Students still in the **waiting room** are not counted; they are counted when
     the host admits them (`/api/moderate`). A join overrides an earlier manual "absent".
  4. `participant_left` adds the minutes to `duration_seconds`; rejoining reopens the record and adds up again.
  5. `room_finished` (class ended or empty) closes open records, sets the session's `ended_at` and marks the
     live class ended. Students who never joined stay **not marked**; the teacher can mark them absent.
- The register shows **time in class** ("42 min · last joined 10:03") and has a **Refresh** button while the class
  is live. One record per student and class is guaranteed by a unique index on `(session_id, student_id)`.
- LiveKit setting: the `webhook` section in `infra/livekit.yaml` (development, already on) or
  `infra/livekit.prod.yaml` (production, see [deployment.md](deployment.md)).

---

## 14. Interface Theme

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

## 15. Future Work

Not built in this project; suggested next steps for the next team:

- **AI assistant:** summaries of notes and lecture material, AI-drafted quizzes for teachers to check
  (ideally with a model that runs on the college server so student data stays on campus).
- **Recommendations:** suggest material, practice quizzes or classes to revise from a student's results.
- **E-mail / Gmail integration:** deadline reminders, grade and recording notices by e-mail, not only in the bell.
- **Live polls and Q&A** inside a live class, and a **course discussion forum**.
- **Deadline reminders:** a scheduled job that reminds students a day before an assignment or quiz is due.

---

## 16. Database Setup & Seeding

```bash
docker compose up -d postgres   # from the repository root
cd web
npm run db:push                 # create/update tables from src/db/schema.ts
npm run db:seed                 # institute settings, ICT department, BTECH-ICT, 2026-AUTUMN term, first super admin
```

In Docker, `web/entrypoint.sh` runs the schema push and seed on every start (the super admin is created only once).
