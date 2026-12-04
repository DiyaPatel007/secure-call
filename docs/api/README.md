# REST API Reference

All API routes live under `web/src/app/api/` and are served from `/api/*`.

- **Authentication:** Protected LMS endpoints require an HTTP-only `lms_session` cookie issued by `POST /api/auth/login`.
- **Meeting Moderation:** Live meeting moderation endpoints use the HMAC-SHA256 `hostKey` issued when creating a meeting or live course session.
- **Content-Type:** JSON (`application/json`) unless noted otherwise (e.g., `multipart/form-data` for logo upload, `text/calendar` for `.ics`, raw bytes for recording pieces).
- **Meeting keys are refused:** every endpoint that stores text (stream posts and edits, comments, materials, assignments, submissions, quizzes, notes) returns `400` with an explanation if the content contains a meeting invite key (`#key=…`), so E2EE keys can never be saved in the database (`lib/meeting-key-guard.ts`).

---

## 1. Authentication & User Preferences

### `POST /api/auth/login`
Authenticate with email or username and password. Sets the HTTP-only `lms_session` cookie (7-day TTL).
- **Body:** `{ "identifier": "admin@dau.ac.in", "password": "..." }`
- **Response (`200`):** `{ "user": { "id", "email", "username", "fullName", "role", "themePreference" } }`
- **Errors:** `400` invalid input, `401` invalid credentials, `403` account not `active`. Successful and failed sign-ins are written to the audit log.
- If the user still has a one-time password (`mustChangePassword`), the LMS pages redirect them to `/change-password`.

### `POST /api/auth/logout`
Deletes the current session from PostgreSQL and clears `lms_session`.
- **Response (`200`):** `{ "ok": true }`

### `GET /api/auth/me`
Returns the currently authenticated user from `lms_session`.
- **Response (`200`):** `{ "user": SessionUser }` (or `401` `{ "user": null }`).

### `PATCH /api/me/preferences`
Updates the authenticated user's theme preference.
- **Body:** `{ "themePreference": "light" | "dark" | "system" }`
- **Response (`200`):** `{ "ok": true, "themePreference": "..." }`

---

## 2. Admin Console Endpoints
*All `/api/admin/*` endpoints (except `GET /api/admin/branding`) require `super_admin` or `admin` role (`403 Forbidden` otherwise).*

### `GET /api/admin/users`
Search and filter the user directory (returns up to 200 users).
- **Query params:** `?q=<name|email|rollNo|username>&role=<super_admin|admin|faculty|staff|student|all>`
- **Response (`200`):** `{ "users": [...] }`

### `POST /api/admin/users`
Create a single user account.
- **Body:**
  ```json
  {
    "email": "jane.doe@dau.ac.in",
    "username": "jane.doe",
    "fullName": "Jane Doe",
    "role": "faculty",
    "studentRollNo": null,
    "employeeId": "EMP-102",
    "password": "Optional, at least 10 characters"
  }
  ```
  *(If `password` is omitted, a random one-time password is generated. Either way the user must change it at first sign-in. Only a `super_admin` may create a `super_admin`.)*
- **Response (`201`):** `{ "user": { "id", "email", "username", "fullName", "role", "studentRollNo", "status" }, "initialPassword": "Xk7p-m3Qa-9tWz" }`

### `POST /api/admin/users/:userId/reset-password`
Issues a new one-time password for a user who forgot theirs, signs them out everywhere and forces a password change at next sign-in. Admins cannot reset their own password here, and only a `super_admin` can reset a `super_admin`.
- **Response (`200`):** `{ "password": "Xk7p-m3Qa-9tWz" }`

### `POST /api/me/password`
The signed-in user changes their own password. Other sessions are signed out.
- **Body:** `{ "currentPassword": "...", "newPassword": "at least 10 characters" }`
- **Response (`200`):** `{ "ok": true }`; `400` with an `error` message if the current password is wrong or the new one is too weak.

### `POST /api/admin/users/import`
Bulk-import users from CSV text. Each new user gets their own random one-time password (`scrypt`-hashed) and must change it at first sign-in. Rows whose email/username already exists are skipped and reported in `errors`. The response includes `credentials: [{ email, username, fullName, password }]` for the new users, returned only this once.
- **Body:**
  ```json
  {
    "csv": "email,fullName,role,studentRollNo,username\n202401001@dau.ac.in,Aarav Shah,student,202401001,aarav.shah"
  }
  ```
- **Response (`200`):** `{ "imported": 1, "errors": [] }`

### `GET /api/admin/branding`
*(Public read)* Returns the active `institute_settings` row (or default DAU palette).

### `PATCH /api/admin/branding`
Update institutional branding metadata and regenerate Light/Dark OKLCH theme tokens from `primaryHex` and `accentHex`.
- **Body (all fields optional):**
  `{ name, shortName, platformTitle, tagline, loginWelcome, supportEmail, footerText, primaryHex, accentHex, defaultTheme }`
- **Response (`200`):** `{ "settings": { ... } }`

### `POST /api/admin/branding/logo`
Upload an institutional logo (`multipart/form-data`, field name `logo`, max 5 MB). Runs `sharp` OKLCH palette extraction and updates `institute_settings`.
- **Response (`200`):** `{ "settings": {...}, "swatches": [...], "primaryHex": "#...", "accentHex": "#..." }`

### `GET /api/admin/academics`
Returns all `departments`, `programs`, `terms`, and `cohorts`.

### `POST /api/admin/academics`
Create a Department, Academic Term, or Cohort using a discriminated `kind` field:
- **Department:** `{ "kind": "department", "code": "CS", "name": "Computer Science" }`
- **Academic Term:** `{ "kind": "term", "code": "2027-SPRING", "name": "Spring 2027", "startDate": "2027-01-05", "endDate": "2027-05-15", "isCurrent": true }`
- **Cohort:** `{ "kind": "cohort", "programId": "<uuid>", "termId": "<uuid|null>", "name": "BTech-2027", "graduationYear": 2027 }`
- **Response (`201`):** `{ "created": { ... } }`

### `GET / POST / PATCH / DELETE /api/admin/courses/:courseId/enrollments`
Re-exports `/api/courses/:courseId/enrollments` for admin console convenience.

---

## 3. Courses, Enrollments & Classroom

### `GET /api/courses`
Lists courses for the authenticated user. Admins see all courses unless `?scope=mine` is passed. Pass `?archived=true` to include archived courses.
- **Response (`200`):** `{ "courses": [...] }`

### `POST /api/courses`
*(Requires `faculty`, `admin`, or `super_admin`)* Creates a course with an auto-generated 7-character `joinCode`.
- **Body:** `{ code, title, section?, description?, bannerColor?, departmentId?, termId?, instructorIds?, studentIds? }`
- **Response (`201`):** `{ "course": { ... } }`

### `POST /api/courses/join`
Allows any authenticated user to join a course as a `student` using its `joinCode`.
- **Body:** `{ "joinCode": "ABC1234" }`
- **Response (`200`):** `{ "course": { ... } }`

### `GET / PATCH / DELETE /api/courses/:courseId`
- `GET`: Returns course details, user's `courseRole`, and `canManage` flag.
- `PATCH` (`canManage`): Update course metadata, `isArchived`, `isPublished`, or `{ "regenerateJoinCode": true }`.
- `DELETE` (`admin`, primary `instructor`, or `createdBy`): Deletes the course.

### `GET / POST / PATCH / DELETE /api/courses/:courseId/enrollments`
- `GET`: Returns active course roster.
- `POST` (`canManage`): Enrolls users using any of these payload shapes:
  - `{ userId, courseRole? }`
  - `{ email, courseRole? }`
  - `{ studentRollNo, courseRole? }`
  - `{ userIds: [...], courseRole? }`
  - `{ identifiers: [...], courseRole? }` *(matches email, username, roll no, or employee ID)*
  - `{ cohortId, courseRole? }`
  - `{ enrollments: [{ userId?, email?, studentRollNo?, courseRole? }] }`
- `PATCH` (`canManage`): Update `{ userId, courseRole?, status? }`.
- `DELETE` (`canManage`): Remove enrollment via `?userId=<uuid>` or body `{ userId }`.

### `GET /api/courses/:courseId/candidates`
*(Requires `canManage`)* Search active platform users for enrollment (`?q=...&role=...`).

---

## 4. Course Stream, Topics, Materials & Assignments

### `GET / POST / PATCH / DELETE /api/courses/:courseId/stream`
- `GET`: Lists stream posts (pinned first, then newest) with nested `comments`.
- `POST`: Create an `announcement` (teaching staff only) or `discussion` (`{ kind?, title?, bodyMd, pinned?, allowComments? }`).
- `PATCH` (`canManage`): Pin/unpin or edit a post (`{ postId, pinned?, bodyMd?, title? }`).
- `DELETE`: Delete a post (`?postId=<uuid>`) by teaching staff or the post's author.

### `POST /api/courses/:courseId/stream/:postId/comments`
Add a comment (`{ "bodyMd": "..." }`) to a stream post (when `allowComments` is true or user is teaching staff).

### `GET / POST / DELETE /api/courses/:courseId/topics`
Manage classwork topics (`?topicId=<uuid>` for `DELETE`).

### `GET / POST / DELETE /api/courses/:courseId/materials`
Manage course materials and external links (`{ title, descriptionMd?, topicId?, externalLinks: [{ label, url }] }`; `?materialId=<uuid>` for `DELETE`).

### `GET / POST / DELETE /api/courses/:courseId/assignments`
Manage course assignments (`{ title, instructionsMd?, topicId?, maxPoints?, dueAt?, submissionMode? }`; `?assignmentId=<uuid>` for `DELETE`). Notifies enrolled students on creation.

### `GET /api/assignments/:assignmentId/submissions`
- **Students:** Returns their own submission.
- **Teaching staff (`canManage`):** Returns full `rosterSubmissions` merged across all active students.

### `POST /api/assignments/:assignmentId/submit`
Student submission workflow (`{ action: "turn_in" | "unsubmit", textContent?, linkUrl? }`). Automatically marks `late` if submitted past `dueAt`.

### `POST /api/assignments/:assignmentId/grade`
*(Requires `canManage`)* Grade a student's work (`{ submissionId?, studentId?, score, feedbackMd?, returnToStudent? }`). Sends a notification when `returnToStudent` is true.

---

## 5. Attendance, Calendar & Live E2EE Classes

### `GET / POST /api/courses/:courseId/attendance`
- `GET`: Teaching staff receive all sessions, records, and student list; students receive sessions and their own records.
- `POST` (`canManage`):
  - Create session: `{ "action": "create_session", "title": "...", "mode": "in_person" | "live_e2ee" }`
  - Mark attendance: `{ "action": "mark", "sessionId": "<uuid>", "records": [{ "studentId": "<uuid>", "status": "present" | "late" | "absent" | "excused" }] }`

### `GET / POST / PATCH /api/courses/:courseId/live`
- `GET`: Lists the 20 most recent `course_live_sessions`.
- `POST` (`canManage`): Creates a LiveKit lecture room, `course_live_sessions` row, and `attendance_sessions` row (`mode: "live_e2ee"`), returning `{ liveSession, attendanceSession, room, hostKey, title }`.
- `PATCH` (`canManage`): Ends a live session (`{ "sessionId": "<uuid>" }`) and stamps `endedAt` on the linked attendance session.

### `GET /api/calendar/ics`
Generates and downloads an RFC 5545 `text/calendar` (`dau-lms-calendar.ics`) feed of upcoming assignment deadlines for the authenticated user's courses.

---

## 6. Standalone E2EE Meetings & LiveKit Integration

### `POST /api/meetings`
Creates an instant E2EE LiveKit room without requiring an LMS course. **Requires a signed-in non-student** (`401` if signed out, `403` for students or users who have not yet changed their one-time password). Logged in the audit log.
- **Body:** `{ "title"?: "...", "kind"?: "lecture" | "meeting", "waitingRoom"?: boolean }`
- **Response (`200`):** `{ "room": "abc-defg-hij", "hostKey": "...", "title": "...", "kind": "..." }`

### `POST /api/meeting-info`
Returns non-secret room metadata for the pre-join screen.
- **Body:** `{ "room": "abc-defg-hij" }`
- **Response (`200`):** `{ "exists": true, "title": "...", "kind": "..." }` (or `{ "exists": false }`).

### `POST /api/token`
Issues a signed LiveKit JWT access token. **Never receives the E2EE `#key` secret.**
- **Body:** `{ "room": "abc-defg-hij", "name": "Alice", "hostKey"?: "..." }`
- **Response (`200`):** `{ "token", "url", "identity", "role": "host" | "participant", "title", "kind", "waiting" }`

### `POST /api/moderate`
*(Requires valid `hostKey`)* Executes host moderation actions on a LiveKit room.
- **Body:** `{ "room": "...", "hostKey": "...", "action": "<action>", "identity"?: "...", "enabled"?: boolean }`
- **Supported `action` values:** `admit`, `admitAll`, `deny`, `remove`, `mute`, `muteAll`, `lowerHand`, `lowerAllHands`, `setWaitingRoom`, `setEveryoneCanShare`, `end`.

### `POST /api/webhooks/livekit`
Receives LiveKit webhook events, verified with `WebhookReceiver` (signed JWT with a hash of the body; anything else gets `401`). Used for automatic attendance:
- `participant_joined` (not for people in the waiting room): creates or reopens the student's `attendance_records` row, `present` within 10 minutes of the start, otherwise `late`.
- `participant_left`: sets `leftAt` and adds to `durationSeconds`.
- `room_finished`: closes open records, sets the attendance session's `endedAt`, marks the live class ended.

Only identities of the form `u_<userId>` that belong to an active student of the course are counted. `/api/token` issues that identity to a signed-in member of the course while its live class is running; everyone else gets a random identity. `POST /api/moderate` with `admit` also marks the admitted student as joined. Returns `500` if the database write fails, so LiveKit retries.

---

## 7. Recordings

The host's browser records the meeting and uploads it in pieces; see [recordings.md](../recordings.md).

### `POST /api/recordings`
Start a recording. Requires a signed-in non-student who is the meeting host.
- **Body:** `{ "room": "abc-defg-hij", "hostKey": "<32 chars>" }`
- **Response (`201`):** `{ "id", "maxChunkBytes", "maxBytes" }`. Sets `recording: true` in the room metadata so every participant sees the indicator.
- **Errors:** `401` signed out, `403` student or not the host, `404` meeting not running, `409` already recording.

### `PUT /api/recordings/:id/chunks/:index`
Upload one piece (raw WebM bytes, about 10 s each; up to 50 MB per piece). Only the recorder, only while recording.
- **Errors:** `400` bad index or empty piece, `404` not found, `409` recording already ended, `413` piece too large or total size limit (`RECORDING_MAX_MB`) reached.

### `POST /api/recordings/:id/finish`
Stop the recording (also sent with `navigator.sendBeacon` when the tab closes).
- **Body:** `{ "durationSeconds"?: number }`
- **Response (`200`):** `{ "ok": true, "status": "processing" }`. The server then joins the pieces with `ffmpeg -c copy` and marks the recording `ready` (or `failed`). Recordings left unfinished are finalised automatically after 10 minutes without a new piece.

### `GET /api/recordings`
List recordings the user may watch (`?courseId=<uuid>` to filter): course recordings for enrolled members, meeting recordings for the recorder, everything for admins.
- **Response (`200`):** `{ "recordings": [{ "id", "title", "kind", "status", "sizeBytes", "durationSeconds", "startedAt", "courseId", "courseCode", "courseTitle", "createdByName", "canDelete" }] }`

### `GET /api/recordings/:id/media`
Stream the video (`video/webm`) with HTTP `Range` support for seeking; `?download=1` downloads it. `404` if the user may not watch it, `409` if it is not ready.

### `DELETE /api/recordings/:id`
Delete a recording (recorder, the course's teachers, or admins). `409` while it is still recording.

---

## 8. Notifications

### `GET /api/notifications`
The 20 newest notifications for the signed-in user (enrolment, announcements, assignments, published quizzes, grades, ready recordings).
- **Response (`200`):** `{ "notifications": [...], "unread": number }`

### `PATCH /api/notifications`
Mark all of the user's notifications as read. **Response (`200`):** `{ "ok": true }`

---

## 9. Course Files

### `GET /api/courses/:courseId/files`
Files attached to a material, an assignment, or submissions.
- **Query:** `materialId=…` or `assignmentId=…`, optional `purpose=material|assignment|submission`.
- Students only receive **their own** submission files. **Response (`200`):** `{ "files": [{ "id", "fileName", "contentType", "sizeBytes", "uploadedBy", "createdAt" }] }`

### `POST /api/courses/:courseId/files`
Upload one file (`multipart/form-data`: `file`, `purpose`, `materialId` or `assignmentId`).
- `material` / `assignment`: teachers only. `submission`: the student, for their own submission.
- **Errors:** `413` larger than `UPLOAD_MAX_MB`, `415` type not allowed (HTML, SVG, executables…), `409` submission already returned.
- **Response (`201`):** `{ "file": {...} }`

### `GET /api/files/:fileId`
Download a file (course members only; submission files only to their student and teachers). Sent with
`X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`; only PDF/PNG/JPEG are shown inline.

### `DELETE /api/files/:fileId`
The uploader or a course teacher. `409` for a file on a returned submission. **Response:** `{ "deleted": true }`

---

## 10. Quizzes

### `GET /api/courses/:courseId/quizzes`
The course's quizzes. Students see only published ones, with their attempts used and best score.

### `POST /api/courses/:courseId/quizzes`
Teachers. **Body:** `{ "title", "instructions"?, "timeLimitMinutes"?, "attemptsAllowed", "dueAt"?, "publish"?: boolean,
"questions": [{ "type": "mcq_single" | "true_false", "prompt", "options": [2–6 strings], "correctIndex", "points" }] }`.
Publishing notifies enrolled students. **Response (`201`):** `{ "quiz": {...} }`

### `GET /api/quizzes/:quizId`
Teachers: the quiz with questions and answers plus every attempt. Students: the quiz settings and their own
attempts; questions without answers only during an open attempt; the review with correct answers only when no
attempts are left or the due date has passed.

### `PUT /api/quizzes/:quizId`
Teachers: update settings and questions (same body as create). Questions are kept unchanged once an attempt
exists. **Response:** `{ "ok": true, "questionsLocked": boolean }`

### `PATCH /api/quizzes/:quizId` · `DELETE /api/quizzes/:quizId`
Teachers: `{ "published": true | false }` publishes a draft (students are notified the first time) or hides it again; `DELETE` removes the quiz and its attempts.

### `POST /api/quizzes/:quizId/attempts`
Students: start an attempt, or resume the open one. `409` when no attempts are left or the quiz is past due.
**Response:** `{ "attemptId" }`

### `POST /api/quiz-attempts/:attemptId`
Save or submit answers. **Body:** `{ "answers": { "<questionId>": optionIndex }, "submit"?: boolean }`.
After the time limit (plus 60 s grace) new answers are ignored and the attempt is marked with what was saved.
**Response:** `{ "saved": true }` or `{ "submitted": true, "score", "total", "timeUp" }`

---

## 11. Personal Notes

### `GET /api/notes` · `POST /api/notes`
The signed-in user's own notes (optional `?courseId=`). `POST` body: `{ "title", "bodyMd", "courseId"? }`
(the course must be one the user belongs to).

### `PATCH /api/notes/:noteId` · `DELETE /api/notes/:noteId`
Owner only (others get `404`). Same body as create.

---

## 12. Analytics

The teacher analytics page (`/courses/:courseId/analytics`) is a server-rendered page, not a JSON API: it reads
the database directly through `lib/analytics.ts` and is available only to the course's teachers.
