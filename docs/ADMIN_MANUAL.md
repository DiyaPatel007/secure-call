# Admin Quick-Access Manual

**A practical operator handbook for controlling and administering your DAU LMS & Secure Call instance.**

---

## 1. Accessing the Admin Console

### Login & Entry URLs
- **Login Page:** `https://<your-domain>/login` *(or `http://localhost:3000/login` in local dev)*
- **Admin Console:** `https://<your-domain>/admin/courses` *(visible in the top navigation bar as **Admin Console** when signed in as `super_admin` or `admin`)*
- **Direct Sub-Pages:**
  - `/admin/courses` — Courses & Enrollment Console
  - `/admin/users` — Student & Staff Directory + CSV Bulk Import
  - `/admin/academics` — Departments, Programs, Academic Terms & Cohorts
  - `/admin/branding` — Institution details and logo palette (saved; the interface uses the ERP theme)
  - `/admin/security` — Security & Audit Logs
- **Recordings:** `/recordings` (admins see every recording and can delete any)

### Default Seeded Super-Admin Credentials
When the database is initialized (`web/src/db/seed.ts`), a default `super_admin` account is created:
- **Email:** `admin@dau.ac.in` *(override with `SEED_ADMIN_EMAIL`)*
- **Username:** `admin`
- **Password:** `Admin@12345` locally *(set `SEED_ADMIN_PASSWORD`; in production it is required and the dev password is refused)*

> [!CAUTION]
> **Production refuses the dev credentials.** Set `SEED_ADMIN_EMAIL` and a strong `SEED_ADMIN_PASSWORD` (12+ characters) in `infra/.env` before the first boot, then change the password after logging in. The super admin is created only once: later boots skip it.

---

## 2. Role Hierarchy & Permissions

### Platform Roles (`users.role`)
| Role | Capabilities |
| --- | --- |
| `super_admin` | Full access to Admin Console, all courses, branding, user management, academics, and audit logs. |
| `admin` | Full access to Admin Console, user directory, course management, branding, and academics. |
| `faculty` | Can create courses (becomes `instructor`), manage enrolled courses, launch E2EE live lectures, post announcements, grade work, and take attendance. |
| `staff` | Standard authenticated user; can join courses via join code and participate in E2EE meetings. |
| `student` | Can join courses via join code, view stream/classwork, submit assignments, view own grades/attendance, and join live E2EE classes. |

### Course-Level Roles (`course_enrollments.course_role`)
| Course Role | Capabilities |
| --- | --- |
| `instructor` | Full course management, grading, attendance, live sessions, and can assign `instructor` / `co_instructor` / `ta` roles. |
| `co_instructor` | Same course management capabilities as `instructor` (cannot assign `instructor` / `co_instructor`). |
| `ta` | Teaching Assistant: can manage classwork, grade submissions, and take attendance. |
| `student` | Enrolled learner: can submit assignments, comment on stream posts, and view personal grades/attendance. |
| `auditor` | Read-only course participant. |

---

## 3. Daily Admin Workflows

### A. Onboarding Users (Single & CSV Bulk Import)
Navigate to **`/admin/users`**:
1. **Single User Creation:** Fill in Email, Username, Full Name, Role (`student`, `faculty`, `staff`, `admin`, `super_admin`), optional Roll No / Employee ID, and an optional initial password. Leave it empty and a random one-time password is generated. The password is shown once on screen; hand it to the person privately.
2. **CSV Bulk Import (`POST /api/admin/users/import`):**
   Upload or paste CSV text with a header row. Supported columns:
   ```csv
   email,fullName,role,studentRollNo,username
   202401001@dau.ac.in,Aarav Shah,student,202401001,aarav.shah
   prof.mehta@dau.ac.in,Dr. R. Mehta,faculty,,rmehta
   ```
   - Accepted header aliases: `fullName` / `full_name` / `name`, and `roll_no` / `student_roll_no`.
   - If `username` is omitted, it defaults to the local part of `email` (before `@`).
   - Every imported user gets their **own random one-time password**. After the import the page lists them once with a **Download as CSV** button; hand each person theirs privately (for example through the class representative or the college email). Rows whose email or username already exists are skipped and listed.
3. **First sign-in:** anyone signing in with a one-time password must choose their own password (at least 10 characters) before they can use the LMS. Users can change it later from their menu (**Change password**).
4. **Forgotten password:** click **Reset password** next to the user. They are signed out everywhere and get a new one-time password, shown to you once. Only a super admin can reset a super admin.
5. **Search & Filter:** Filter the directory by keyword (name, email, roll no, username) or by role.

### B. Creating Courses & Enrolling Students
Navigate to **`/admin/courses`**:
1. **Create a Course:** Enter Course Code (e.g., `CS301`), Title, optional Section, Description, Department, Academic Term, and Banner Color. A unique 7-character uppercase **Join Code** is generated automatically.
2. **Assign Faculty & Students:** Admins can assign `instructorIds` and `studentIds` during creation, or manage enrollments afterward.
3. **Flexible Enrollment (`POST /api/courses/:courseId/enrollments`):**
   Enroll users by:
   - Single `userId`, `email`, or `studentRollNo`
   - Batch `userIds` or `identifiers` (matches email, username, roll no, or employee ID)
   - Entire **Cohort** (`cohortId`)
   - Mixed `enrollments` array with per-user `courseRole`
4. **Archive / Regenerate Join Code:** Update course metadata, archive completed courses (`isArchived: true`), or rotate the `joinCode` at any time.

### C. Academic Structure Setup
Navigate to **`/admin/academics`** to view and manage:
- **Departments** (e.g., `ICT` — *Information and Communication Technology*)
- **Programs** (linked to a Department, with `degreeLevel` e.g. `UG`, `PG`)
- **Academic Terms** (e.g., `2026-AUTUMN`, start/end dates, and `isCurrent` flag)
- **Cohorts** (student batches linked to a Program and optional Term, with `graduationYear`)

> **Tip:** API endpoint `POST /api/admin/academics` supports creating `department`, `term`, and `cohort` records programmatically (`kind: "department" | "term" | "cohort"`).

### D. Branding
Navigate to **`/admin/branding`**:
1. **Institution details:** Institution Name, Short Name, Platform Title (shown in the header), Tagline, Login Welcome message, Support Email, Footer Text and Default Theme.
2. **Logo palette:** upload a PNG, SVG or WebP logo (max 5 MB); `sharp` extracts colours in OKLCH space and generates WCAG-AA light and dark palettes, which are saved.
3. **What the interface uses:** the look follows the college ERP (official DAU logos in `web/public/`, charcoal menu bar, coral-red accent, Montserrat), defined in `web/src/app/globals.css`. Saved palettes are **not applied automatically yet** (future work). To change the campus photo on the login page, replace `web/public/login-bg.jpg` and rebuild.

### E. Security & Audit Monitoring
Navigate to **`/admin/security`**:
- Displays the latest 100 entries from `audit_logs`: who did what, target, IP address and time.
- Recorded events: sign-ins and **failed sign-ins**, password changes and resets, user creation and CSV import, course, enrolment, academics and branding changes, meeting creation, recording start, stop and delete, quiz create/publish/delete.
- Sessions are stored in PostgreSQL (`sessions`) as HMAC-SHA256 hashes of a 32-byte random token, delivered via HTTP-only `lms_session` cookies (7-day TTL).

---

## 4. Controlling Live E2EE Classes & Meetings

When hosting a live lecture (launched from a Course page via `POST /api/courses/:courseId/live` or from `/` via `POST /api/meetings`), the **Host** (identified by the `#host=` secret in their URL) has full moderation control in the **People** panel:

| Control | Action |
| --- | --- |
| **Waiting Room** | Admit individual attendees, **Admit all**, or **Deny** entry. Toggle waiting room on/off mid-call. |
| **Audio Moderation** | Mute a specific participant or **Mute all** non-host participants. |
| **Screen Share Policy** | Toggle **"Everyone can share screen"** on or off (turning it off immediately revokes active participant shares). |
| **Hand Raising** | Lower an individual hand or **Lower all hands**. |
| **Remove / End** | Remove a disruptive participant (`removeParticipant`) or **End meeting for all** (`deleteRoom`). |
| **Safety Code** | Read the 12-digit **Safety Code** aloud at the start of class so students can verify no MITM or wrong-key mismatch occurred. |
| **Record** | Start/stop recording (signed-in faculty/staff host only). Everyone sees a **Recording** label; the file appears under **Recordings** a few seconds after stopping. |

### Sharing a Live Class Safely
Start the class from the course page, then use **Copy student link** and send it **outside the LMS** (class group or college e-mail). Do not paste it into the course stream: the LMS refuses any text containing a meeting key, because storing it would let the server decrypt the class.

### Recordings
- Course recordings are visible to the course's members; meeting recordings to the person who recorded them; admins see all (`/recordings`).
- The recorder, the course's teachers and admins can delete a recording.
- Storage is the server disk by default; switch to an S3-compatible bucket with `STORAGE_DRIVER=s3` (see [deployment.md](deployment.md) and [recordings.md](recordings.md)). `RECORDING_MAX_MB` limits the size of one recording.
- Saved recordings are protected by LMS logins, not by end-to-end encryption.

### Attendance for Live Classes
When a live session is started from a course, a `course_live_sessions` row and an `attendance_sessions` row (`mode: "live_e2ee"`) are created. Attendance is then **marked automatically**: signed-in students of the course who join are recorded as present (within 10 minutes of the start) or late, with their time in class, using LiveKit's signed webhooks. People in the waiting room are counted only after they are admitted. The teacher can still correct the register on the **Attendance** tab.

For this to work, LiveKit's `webhook` section must point to the web app (`infra/livekit.yaml` in development already does; for production uncomment it in `infra/livekit.prod.yaml`, see [deployment.md](deployment.md)). Students must open the class while **signed in** to the LMS; guests are never counted.

### Teacher Analytics
Each course has an **Analytics** tab for its teachers: hand-in, quiz and attendance rates, per-assignment and per-quiz results, and a list of students who may need help (2+ missing assignments, attendance below 75 % or average below 40 %). Nothing needs to be set up.

### File Uploads
Teachers attach files to materials and assignments; students attach files to submissions. The size limit is
`UPLOAD_MAX_MB` (default 25). Files are kept in the same storage as recordings (`lms_storage` volume or S3)
and are deleted together with their material, assignment or course.

---

## 5. Quick CLI Cheat Sheet for Operators

```bash
# Start full stack (LiveKit + PostgreSQL + Web)
docker compose up -d --build

# View live logs
docker compose logs -f web livekit postgres

# Re-run database schema push & seed manually
docker compose exec web sh -c "cd /app && npx drizzle-kit push --config ./drizzle/drizzle.config.ts"
docker compose exec web sh -c "cd /app/web && /app/node_modules/.bin/tsx src/db/seed.ts"

# Production stack (infra/docker-compose.prod.yml)
cd infra
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f caddy livekit web
```
