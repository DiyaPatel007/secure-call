import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "super_admin",
  "admin",
  "faculty",
  "staff",
  "student",
]);

export const userStatusEnum = pgEnum("user_status", [
  "active",
  "suspended",
  "graduated",
  "invited",
]);

export const authProviderEnum = pgEnum("auth_provider", [
  "local",
  "oidc",
  "saml",
]);

export const themePreferenceEnum = pgEnum("theme_preference", [
  "light",
  "dark",
  "system",
]);

export type ThemeTokens = {
  canvas: string;
  surface: string;
  tile: string;
  line: string;
  ink: string;
  muted: string;
  brand: string;
  brandSoft: string;
  brandInk: string;
  onBrand: string;
  accent: string;
};

export type ExtractedSwatch = {
  hex: string;
  oklch: { l: number; c: number; h: number };
  salience: number;
};

export const instituteSettings = pgTable("institute_settings", {
  id: integer("id").primaryKey().default(1),
  name: text("name").notNull().default("Dhirubhai Ambani University"),
  shortName: text("short_name").notNull().default("DAU"),
  platformTitle: text("platform_title").notNull().default("DAU LMS"),
  tagline: text("tagline").notNull().default("formerly DA-IICT"),
  loginWelcome: text("login_welcome")
    .notNull()
    .default("Sign in with your institutional account to access your courses and live classes."),
  supportEmail: text("support_email").notNull().default("support@dau.ac.in"),
  footerText: text("footer_text").notNull().default("Dhirubhai Ambani University · Self-Hosted E2EE LMS"),
  logoUrl: text("logo_url").default("/dau-logo.png"),
  darkLogoUrl: text("dark_logo_url"),
  faviconUrl: text("favicon_url"),
  extractedSwatches: jsonb("extracted_swatches").$type<ExtractedSwatch[]>().default([]),
  primaryHex: text("primary_hex").notNull().default("#dc5050"),
  accentHex: text("accent_hex").notNull().default("#2563eb"),
  lightTokens: jsonb("light_tokens").$type<ThemeTokens>().notNull(),
  darkTokens: jsonb("dark_tokens").$type<ThemeTokens>().notNull(),
  defaultTheme: themePreferenceEnum("default_theme").notNull().default("system"),
  ssoConfig: jsonb("sso_config").$type<Record<string, unknown>>().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by"),
});

export const departments = pgTable("departments", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  headUserId: uuid("head_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const programs = pgTable("programs", {
  id: uuid("id").defaultRandom().primaryKey(),
  departmentId: uuid("department_id")
    .notNull()
    .references(() => departments.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  degreeLevel: text("degree_level").notNull().default("UG"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const academicTerms = pgTable("academic_terms", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }).notNull(),
  isCurrent: boolean("is_current").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cohorts = pgTable("cohorts", {
  id: uuid("id").defaultRandom().primaryKey(),
  programId: uuid("program_id")
    .notNull()
    .references(() => programs.id, { onDelete: "cascade" }),
  termId: uuid("term_id").references(() => academicTerms.id, { onDelete: "set null" }),
  name: text("name").notNull().unique(),
  graduationYear: integer("graduation_year"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  studentRollNo: text("student_roll_no").unique(),
  employeeId: text("employee_id").unique(),
  fullName: text("full_name").notNull(),
  avatarUrl: text("avatar_url"),
  phone: text("phone"),
  bio: text("bio"),
  role: userRoleEnum("role").notNull().default("student"),
  departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
  programId: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  admissionYear: integer("admission_year"),
  passwordHash: text("password_hash"),
  // Set when an admin creates or resets the password: the user must pick their own at next sign-in.
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  authProvider: authProviderEnum("auth_provider").notNull().default("local"),
  themePreference: themePreferenceEnum("theme_preference").notNull().default("system"),
  status: userStatusEnum("status").notNull().default("active"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cohortMembers = pgTable(
  "cohort_members",
  {
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cohortId, t.userId] })],
);

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const courseRoleEnum = pgEnum("course_role", [
  "instructor",
  "co_instructor",
  "ta",
  "student",
  "auditor",
]);

export const enrollmentStatusEnum = pgEnum("enrollment_status", [
  "active",
  "dropped",
  "completed",
]);

export const streamPostKindEnum = pgEnum("stream_post_kind", [
  "announcement",
  "discussion",
  "poll",
  "system_event",
]);

export const courses = pgTable("courses", {
  id: uuid("id").defaultRandom().primaryKey(),
  termId: uuid("term_id").references(() => academicTerms.id, { onDelete: "set null" }),
  departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
  code: text("code").notNull(),
  title: text("title").notNull(),
  section: text("section"),
  description: text("description"),
  joinCode: text("join_code").unique(),
  bannerColor: text("banner_color").notNull().default("#dc5050"),
  isArchived: boolean("is_archived").notNull().default(false),
  isPublished: boolean("is_published").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const courseEnrollments = pgTable(
  "course_enrollments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cohortId: uuid("cohort_id").references(() => cohorts.id, { onDelete: "set null" }),
    courseRole: courseRoleEnum("course_role").notNull().default("student"),
    status: enrollmentStatusEnum("status").notNull().default("active"),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const courseTopics = pgTable("course_topics", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const streamPosts = pgTable("stream_posts", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: streamPostKindEnum("kind").notNull().default("announcement"),
  title: text("title"),
  bodyMd: text("body_md").notNull(),
  pinned: boolean("pinned").notNull().default(false),
  allowComments: boolean("allow_comments").notNull().default(true),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
});

export const postComments = pgTable("post_comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  postId: uuid("post_id")
    .notNull()
    .references(() => streamPosts.id, { onDelete: "cascade" }),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  bodyMd: text("body_md").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const courseMaterials = pgTable("course_materials", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").references(() => courseTopics.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  descriptionMd: text("description_md"),
  externalLinks: jsonb("external_links").$type<Array<{ label: string; url: string }>>().default([]),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const submissionModeEnum = pgEnum("submission_mode", [
  "file_upload",
  "rich_text",
  "url",
  "code_snippet",
  "in_person",
  "mixed",
]);

export const submissionStatusEnum = pgEnum("submission_status", [
  "assigned",
  "draft",
  "turned_in",
  "late",
  "returned",
  "excused",
]);

export const gradebookCategories = pgTable("gradebook_categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  weightPct: integer("weight_pct").notNull().default(100),
  dropLowestN: integer("drop_lowest_n").notNull().default(0),
});

export const rubrics = pgTable("rubrics", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  totalPoints: integer("total_points").notNull().default(100),
  criteria: jsonb("criteria")
    .$type<
      Array<{
        id: string;
        title: string;
        maxPoints: number;
        levels: Array<{ label: string; points: number; description?: string }>;
      }>
    >()
    .default([]),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assignments = pgTable("assignments", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").references(() => courseTopics.id, { onDelete: "set null" }),
  categoryId: uuid("category_id").references(() => gradebookCategories.id, { onDelete: "set null" }),
  rubricId: uuid("rubric_id").references(() => rubrics.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  instructionsMd: text("instructions_md"),
  maxPoints: integer("max_points").notNull().default(100),
  dueAt: timestamp("due_at", { withTimezone: true }),
  submissionMode: submissionModeEnum("submission_mode").notNull().default("mixed"),
  publishedAt: timestamp("published_at", { withTimezone: true }).defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const submissions = pgTable("submissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  assignmentId: uuid("assignment_id")
    .notNull()
    .references(() => assignments.id, { onDelete: "cascade" }),
  studentId: uuid("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  status: submissionStatusEnum("status").notNull().default("assigned"),
  textContent: text("text_content"),
  linkUrl: text("link_url"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  returnedAt: timestamp("returned_at", { withTimezone: true }),
  score: integer("score"),
  rubricScores: jsonb("rubric_scores").$type<Record<string, number>>().default({}),
  feedbackMd: text("feedback_md"),
  gradedBy: uuid("graded_by").references(() => users.id, { onDelete: "set null" }),
  gradedAt: timestamp("graded_at", { withTimezone: true }),
});

export const questionTypeEnum = pgEnum("question_type", [
  "mcq_single",
  "mcq_multi",
  "true_false",
  "short_answer",
  "numerical",
  "essay",
  "code",
]);

export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "late",
  "absent",
  "excused",
]);

export const questionCategories = pgTable("question_categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
});

export const questions = pgTable("questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  categoryId: uuid("category_id")
    .notNull()
    .references(() => questionCategories.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  type: questionTypeEnum("type").notNull().default("mcq_single"),
  promptMd: text("prompt_md").notNull(),
  options: jsonb("options").$type<string[]>().default([]),
  correctAnswer: jsonb("correct_answer").$type<unknown>(),
  defaultPoints: integer("default_points").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quizzes = pgTable("quizzes", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  instructionsMd: text("instructions_md"),
  timeLimitMinutes: integer("time_limit_minutes"),
  maxAttempts: integer("max_attempts").notNull().default(1),
  availableFrom: timestamp("available_from", { withTimezone: true }),
  dueAt: timestamp("due_at", { withTimezone: true }),
  // null = draft (only teachers see it).
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    points: integer("points").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.quizId, t.questionId] })],
);

export const quizAttempts = pgTable("quiz_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  quizId: uuid("quiz_id")
    .notNull()
    .references(() => quizzes.id, { onDelete: "cascade" }),
  studentId: uuid("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  attemptNo: integer("attempt_no").notNull().default(1),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  autoScore: integer("auto_score").default(0),
  answers: jsonb("answers").$type<Record<string, unknown>>().default({}),
});

export const courseLiveSessions = pgTable("course_live_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  roomCode: text("room_code").notNull(),
  title: text("title").notNull(),
  startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull().default("live"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendanceSessions = pgTable("attendance_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  mode: text("mode").notNull().default("live_e2ee"),
  liveSessionId: uuid("live_session_id").references(() => courseLiveSessions.id, {
    onDelete: "set null",
  }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const attendanceRecords = pgTable("attendance_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => attendanceSessions.id, { onDelete: "cascade" }),
  studentId: uuid("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  status: attendanceStatusEnum("status").notNull().default("present"),
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  leftAt: timestamp("left_at", { withTimezone: true }),
  durationSeconds: integer("duration_seconds").notNull().default(0),
}, (t) => [uniqueIndex("attendance_records_session_student").on(t.sessionId, t.studentId)]);

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Meeting and lecture recordings. The host's browser records (the server cannot: media is
// end-to-end encrypted) and uploads pieces while recording; the server then joins them into
// one file. Files live in object storage (lib/storage), only their location is stored here.
export const recordings = pgTable("recordings", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomCode: text("room_code").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("meeting"), // "meeting" | "lecture"
  // Set for course live classes: then enrolled course members may watch it.
  courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  // recording -> processing -> ready | failed
  status: text("status").notNull().default("recording"),
  mimeType: text("mime_type").notNull().default("video/webm"),
  storageKey: text("storage_key"), // the final file, once ready
  chunkCount: integer("chunk_count").notNull().default(0),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
  durationSeconds: integer("duration_seconds"),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  // Last uploaded piece: a recording silent for a while (host browser closed) is finished automatically.
  lastChunkAt: timestamp("last_chunk_at", { withTimezone: true }),
});

// Files uploaded to the LMS: lecture material, assignment attachments and student submissions.
export const courseFiles = pgTable("course_files", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  // "material" (on a material), "assignment" (teacher attachment), "submission" (student work)
  purpose: text("purpose").notNull(),
  materialId: uuid("material_id").references(() => courseMaterials.id, { onDelete: "cascade" }),
  assignmentId: uuid("assignment_id").references(() => assignments.id, { onDelete: "cascade" }),
  uploadedBy: uuid("uploaded_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  storageKey: text("storage_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Personal study notes. Private to their author; optionally linked to a course.
export const notes = pgTable("notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").references(() => courses.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  bodyMd: text("body_md").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
