"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  Shield,
  Users,
  Video,
  X,
} from "lucide-react";
import type { UserRole } from "@/lib/auth/session";

type CourseCard = {
  id: string;
  code: string;
  title: string;
  section: string | null;
  description: string | null;
  bannerColor: string;
  joinCode: string | null;
  courseRole: string | null;
  instructors: string[];
  studentCount: number;
  isLive: boolean;
  upcomingAssignments: Array<{
    id: string;
    title: string;
    dueAt: string | null;
    maxPoints: number;
    status: string;
  }>;
};

type TodoItem = {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  dueAt: string | null;
  maxPoints: number;
  status: string;
  score: number | null;
};

type ReviewItem = {
  assignmentId: string;
  courseId: string;
  courseCode: string;
  assignmentTitle: string;
  studentName: string;
  status: string;
};

type ProfessorOption = {
  id: string;
  fullName: string;
  email: string;
  role: string;
};

const BANNER_COLORS = [
  "#d97724",
  "#1a73e8",
  "#137333",
  "#9334e6",
  "#c5221f",
  "#007b83",
  "#e37400",
  "#3c4043",
];

function roleBadgeLabel(courseRole: string | null, userRole: UserRole) {
  if (courseRole === "instructor") return "Professor";
  if (courseRole === "co_instructor") return "Co-Instructor";
  if (courseRole === "ta") return "TA";
  if (courseRole === "student") return "Student";
  if (userRole === "admin" || userRole === "super_admin") return "Admin";
  return "Member";
}

export function DashboardClient({
  user,
  courses,
  todoItems,
  reviewItems,
  professorOptions,
}: {
  user: { id: string; fullName: string; role: UserRole };
  courses: CourseCard[];
  todoItems: TodoItem[];
  reviewItems: ReviewItem[];
  professorOptions: ProfessorOption[];
}) {
  const router = useRouter();
  const isAdmin = user.role === "super_admin" || user.role === "admin";
  const canCreate = isAdmin || user.role === "faculty";
  const isStudentView = user.role === "student" || user.role === "staff";

  // Join Class modal
  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Create Class modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [section, setSection] = useState("");
  const [description, setDescription] = useState("");
  const [bannerColor, setBannerColor] = useState(BANNER_COLORS[0]);
  const [selectedProfessors, setSelectedProfessors] = useState<string[]>([]);

  // Admin filter
  const [adminScope, setAdminScope] = useState<"all" | "mine">("all");

  const displayedCourses =
    isAdmin && adminScope === "mine"
      ? courses.filter((c) => c.courseRole !== null)
      : courses;

  const teachingCourses = displayedCourses.filter(
    (c) =>
      c.courseRole === "instructor" ||
      c.courseRole === "co_instructor" ||
      c.courseRole === "ta",
  );
  const enrolledStudentCourses = displayedCourses.filter(
    (c) => c.courseRole === "student" || c.courseRole === "auditor",
  );

  async function handleJoinCourse(e: React.FormEvent) {
    e.preventDefault();
    setJoining(true);
    setJoinError(null);
    try {
      const res = await fetch("/api/courses/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setJoinError(data.error ?? "Invalid join code");
        return;
      }
      setShowJoin(false);
      setJoinCode("");
      router.push(`/courses/${data.course.id}`);
      router.refresh();
    } finally {
      setJoining(false);
    }
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          title,
          section: section || null,
          description: description || null,
          bannerColor,
          instructorIds: isAdmin ? selectedProfessors : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error ?? "Failed to create course");
        return;
      }
      setShowCreate(false);
      setCode("");
      setTitle("");
      setSection("");
      setDescription("");
      setSelectedProfessors([]);
      router.push(`/courses/${data.course.id}`);
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Top Hero / Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            Welcome back, {user.fullName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isAdmin
              ? "Institute Classroom Overview — create courses, assign professors, and enroll students."
              : user.role === "faculty"
                ? "Your teaching classrooms, classwork, grading, and live E2EE lectures."
                : "Your registered classes, upcoming assignments, and live sessions."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setShowJoin(true);
              setJoinError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-brand"
          >
            <KeyRound className="h-4 w-4 text-brand" />
            <span>Join Class</span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setShowCreate(true);
                setCreateError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-on-brand shadow-sm transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              <span>Create Class</span>
            </button>
          )}

          {isAdmin && (
            <Link
              href="/admin/courses"
              className="inline-flex md:hidden items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:border-brand"
            >
              <Shield className="h-4 w-4 text-brand" />
              <span>Manage Courses &amp; Rosters</span>
            </Link>
          )}

          {/* The header has these two links on wider screens; phones only see them here. */}
          <Link
            href="/"
            className="inline-flex md:hidden items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:border-brand"
          >
            <Video className="h-4 w-4 text-brand" />
            <span>Ad-Hoc E2EE Call</span>
          </Link>
        </div>
      </div>

      {/* Student To-Do / Upcoming Deadlines */}
      {isStudentView && todoItems.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <CalendarClock className="h-4 w-4 text-brand" />
              <span>To-Do Across Your Registered Courses</span>
            </h2>
            <Link href="/calendar" className="text-xs font-medium text-brand hover:underline">
              View Calendar →
            </Link>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {todoItems.map((item) => (
              <Link
                key={item.id}
                href={`/courses/${item.courseId}/classwork`}
                className="flex flex-col justify-between rounded-xl border border-line bg-tile/60 p-3 transition-colors hover:border-brand"
              >
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-brand">
                    {item.courseCode}
                  </span>
                  <div className="mt-0.5 text-sm font-medium text-ink">{item.title}</div>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-muted">
                  <span>
                    {item.dueAt
                      ? `Due ${new Date(item.dueAt).toLocaleDateString()}`
                      : "No due date"}
                  </span>
                  <span>{item.maxPoints} pts</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Professor To-Review Queue */}
      {!isStudentView && reviewItems.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
            <ClipboardCheck className="h-4 w-4 text-brand" />
            <span>To Review ({reviewItems.length} waiting for grade)</span>
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {reviewItems.slice(0, 6).map((item, idx) => (
              <Link
                key={`${item.assignmentId}-${idx}`}
                href={`/courses/${item.courseId}/classwork`}
                className="flex items-center justify-between rounded-xl border border-line bg-tile/60 px-3.5 py-2.5 text-xs hover:border-brand"
              >
                <div>
                  <div className="font-semibold text-brand">{item.courseCode}</div>
                  <div className="font-medium text-ink">{item.assignmentTitle}</div>
                  <div className="text-muted">Submitted by {item.studentName}</div>
                </div>
                <span className="rounded bg-brand-soft px-2 py-0.5 font-medium text-brand-ink">
                  Grade →
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Admin scope toggle */}
      {isAdmin && courses.length > 0 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAdminScope("all")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              adminScope === "all"
                ? "bg-brand text-on-brand"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            All Institute Courses ({courses.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminScope("mine")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              adminScope === "mine"
                ? "bg-brand text-on-brand"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            My Enrolled Courses
          </button>
        </div>
      )}

      {/* Course Grids */}
      {displayedCourses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
          <BookOpen className="mx-auto mb-3 h-9 w-9 text-muted" />
          <h2 className="text-base font-semibold text-ink">
            {isStudentView ? "No registered courses yet" : "No courses yet"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {isStudentView
              ? "Click 'Join Class' with a course code from your professor, or ask an administrator to enroll you."
              : "Click 'Create Class' to start a new classroom, or open the Admin Courses console."}
          </p>
        </div>
      ) : user.role === "faculty" && enrolledStudentCourses.length > 0 ? (
        <div className="space-y-8">
          <CourseSection
            title="Teaching"
            courses={teachingCourses}
            userRole={user.role}
            isStudentView={false}
          />
          <CourseSection
            title="Enrolled In"
            courses={enrolledStudentCourses}
            userRole={user.role}
            isStudentView={true}
          />
        </div>
      ) : (
        <CourseSection
          title={
            isAdmin
              ? adminScope === "all"
                ? "All Courses"
                : "My Courses"
              : isStudentView
                ? "My Registered Courses"
                : "Teaching"
          }
          courses={displayedCourses}
          userRole={user.role}
          isStudentView={isStudentView}
        />
      )}

      {/* Join Class Modal */}
      {showJoin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Join a Class</h2>
              <button
                type="button"
                onClick={() => setShowJoin(false)}
                className="rounded-lg p-1 text-muted hover:bg-tile hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-xs text-muted">
              Ask your professor for the 7-character class code, then enter it here.
            </p>
            {joinError && (
              <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {joinError}
              </div>
            )}
            <form onSubmit={handleJoinCourse} className="space-y-4">
              <input
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. A1B2C3D"
                className="w-full rounded-xl border border-line bg-tile px-4 py-2.5 text-center font-mono text-lg font-bold tracking-widest text-ink focus:border-brand focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowJoin(false)}
                  className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-tile"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
                >
                  {joining && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Join</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Class Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Create Class</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-muted hover:bg-tile hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {createError && (
              <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {createError}
              </div>
            )}
            <form onSubmit={handleCreateCourse} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Course Code *</label>
                  <input
                    required
                    placeholder="CS301"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-muted">Class Name *</label>
                  <input
                    required
                    placeholder="Operating Systems"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Section</label>
                <input
                  placeholder="Section A · Autumn 2026"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Description</label>
                <textarea
                  rows={2}
                  placeholder="Course details..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">Banner Color</label>
                <div className="flex flex-wrap gap-2">
                  {BANNER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBannerColor(hex)}
                      className={`h-7 w-7 rounded-full border-2 ${
                        bannerColor === hex ? "scale-110 border-white ring-2 ring-brand" : "border-transparent"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {isAdmin && professorOptions.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Assign Professors ({selectedProfessors.length} selected)
                  </label>
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-line bg-tile p-2">
                    {professorOptions.map((p) => {
                      const checked = selectedProfessors.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedProfessors((prev) =>
                                  checked ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                                )
                              }
                            />
                            <span className="font-medium text-ink">{p.fullName}</span>
                            <span className="text-muted">({p.email})</span>
                          </span>
                          <span className="text-[10px] uppercase text-muted">{p.role}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-tile"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Create</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function CourseSection({
  title,
  courses,
  userRole,
  isStudentView,
}: {
  title: string;
  courses: CourseCard[];
  userRole: UserRole;
  isStudentView: boolean;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{title}</h2>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {courses.map((c) => (
          <div
            key={c.id}
            className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition-all hover:border-brand hover:shadow-md"
          >
            <Link
              href={`/courses/${c.id}`}
              className="block p-5 text-white"
              style={{ backgroundColor: c.bannerColor || "#d97724" }}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider opacity-90">
                <span>
                  {c.code} {c.section ? `· ${c.section}` : ""}
                </span>
                <div className="flex items-center gap-1.5">
                  {c.isLive && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      <Radio className="h-2.5 w-2.5 animate-pulse" />
                      LIVE
                    </span>
                  )}
                  <span className="rounded bg-black/25 px-2 py-0.5 text-[10px]">
                    {roleBadgeLabel(c.courseRole, userRole)}
                  </span>
                </div>
              </div>
              <div className="mt-1.5 truncate text-lg font-bold group-hover:underline">
                {c.title}
              </div>
              <div className="mt-1 truncate text-xs text-white/90">
                {c.instructors.length > 0
                  ? c.instructors.join(", ")
                  : "Professor unassigned"}
              </div>
            </Link>

            <div className="flex flex-1 flex-col justify-between p-4">
              <div className="min-h-[3.25rem] space-y-1.5 text-xs">
                {c.upcomingAssignments.length > 0 ? (
                  c.upcomingAssignments.map((a) => (
                    <Link
                      key={a.id}
                      href={`/courses/${c.id}/classwork`}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-muted hover:bg-tile hover:text-ink"
                    >
                      <span className="truncate font-medium text-ink">{a.title}</span>
                      <span className="shrink-0 text-[11px]">
                        {isStudentView && a.status === "returned" ? (
                          <span className="inline-flex items-center gap-1 text-green-500">
                            <CheckCircle2 className="h-3 w-3" /> Graded
                          </span>
                        ) : a.dueAt ? (
                          new Date(a.dueAt).toLocaleDateString()
                        ) : (
                          `${a.maxPoints} pts`
                        )}
                      </span>
                    </Link>
                  ))
                ) : (
                  <p className="px-2 py-1 text-muted">
                    {isStudentView
                      ? "No upcoming classwork due."
                      : `${c.studentCount} student(s) enrolled`}
                  </p>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
                <div className="flex items-center gap-3">
                  <Link
                    href={`/courses/${c.id}/classwork`}
                    className="inline-flex items-center gap-1 hover:text-brand"
                    title="Classwork"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Classwork</span>
                  </Link>
                  <Link
                    href={`/courses/${c.id}/grades`}
                    className="inline-flex items-center gap-1 hover:text-brand"
                    title="Grades"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    <span>Grades</span>
                  </Link>
                  <Link
                    href={`/courses/${c.id}/people`}
                    className="inline-flex items-center gap-1 hover:text-brand"
                    title="People"
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>{c.studentCount}</span>
                  </Link>
                </div>
                <Link
                  href={`/courses/${c.id}`}
                  className="font-semibold text-brand hover:underline"
                >
                  Open →
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
