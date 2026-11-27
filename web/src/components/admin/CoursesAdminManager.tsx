"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  BookPlus,
  Check,
  Code2,
  Copy,
  ExternalLink,
  GraduationCap,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";

type InstructorSummary = {
  id: string;
  fullName: string;
  email: string;
  courseRole: string;
};

type CourseItem = {
  id: string;
  code: string;
  title: string;
  section: string | null;
  description: string | null;
  joinCode: string | null;
  bannerColor: string;
  isArchived: boolean;
  departmentId: string | null;
  termId: string | null;
  createdAt: string;
  instructors: InstructorSummary[];
  studentCount: number;
};

type UserOption = {
  id: string;
  fullName: string;
  email: string;
  username: string;
  studentRollNo: string | null;
  employeeId: string | null;
  role: string;
};

type RosterEntry = {
  enrollmentId: string;
  userId: string;
  fullName: string;
  email: string;
  username: string;
  studentRollNo: string | null;
  employeeId: string | null;
  userRole: string;
  courseRole: string;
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

export function CoursesAdminManager({
  initialCourses,
  users,
  departments,
  terms,
  cohorts,
}: {
  initialCourses: CourseItem[];
  users: UserOption[];
  departments: Array<{ id: string; code: string; name: string }>;
  terms: Array<{ id: string; code: string; name: string }>;
  cohorts: Array<{ id: string; name: string }>;
}) {
  const [courses, setCourses] = useState<CourseItem[]>(initialCourses);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create Course modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [section, setSection] = useState("");
  const [description, setDescription] = useState("");
  const [bannerColor, setBannerColor] = useState(BANNER_COLORS[0]);
  const [departmentId, setDepartmentId] = useState("");
  const [termId, setTermId] = useState(terms[0]?.id ?? "");
  const [selectedInstructors, setSelectedInstructors] = useState<string[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);

  // Manage Course / Roster modal
  const [activeCourse, setActiveCourse] = useState<CourseItem | null>(null);
  const [modalTab, setModalTab] = useState<"professors" | "students" | "settings">("professors");
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [profSearch, setProfSearch] = useState("");
  const [profRole, setProfRole] = useState<"instructor" | "co_instructor" | "ta">("instructor");
  const [studentSearch, setStudentSearch] = useState("");
  const [bulkIdentifiers, setBulkIdentifiers] = useState("");
  const [selectedCohortId, setSelectedCohortId] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Settings edit state
  const [editTitle, setEditTitle] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editSection, setEditSection] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editColor, setEditColor] = useState("#d97724");

  const facultyCandidates = useMemo(
    () =>
      users.filter(
        (u) => u.role === "faculty" || u.role === "admin" || u.role === "super_admin",
      ),
    [users],
  );

  const studentCandidates = useMemo(
    () => users.filter((u) => u.role === "student" || u.role === "staff"),
    [users],
  );

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((c) => {
      if (!showArchived && c.isArchived) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        (c.section ?? "").toLowerCase().includes(q) ||
        c.instructors.some((i) => i.fullName.toLowerCase().includes(q))
      );
    });
  }, [courses, query, showArchived]);

  async function reloadCourses() {
    const res = await fetch("/api/courses?archived=true");
    const data = await res.json();
    if (res.ok && Array.isArray(data.courses)) {
      setCourses(data.courses);
      if (activeCourse) {
        const updated = data.courses.find((c: CourseItem) => c.id === activeCourse.id);
        if (updated) setActiveCourse(updated);
      }
    }
  }

  async function openRosterModal(
    course: CourseItem,
    tab: "professors" | "students" | "settings" = "professors",
  ) {
    setActiveCourse(course);
    setModalTab(tab);
    setEditTitle(course.title);
    setEditCode(course.code);
    setEditSection(course.section ?? "");
    setEditDesc(course.description ?? "");
    setEditColor(course.bannerColor || "#d97724");
    setErrorMsg(null);
    await loadRoster(course.id);
  }

  async function loadRoster(courseId: string) {
    setRosterLoading(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/enrollments`);
      const data = await res.json();
      if (res.ok && data.roster) {
        setRoster(data.roster);
      }
    } finally {
      setRosterLoading(false);
    }
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setFeedback(null);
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
          departmentId: departmentId || null,
          termId: termId || null,
          instructorIds: selectedInstructors,
          studentIds: selectedStudents,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to create course");
        return;
      }
      setShowCreate(false);
      setCode("");
      setTitle("");
      setSection("");
      setDescription("");
      setSelectedInstructors([]);
      setSelectedStudents([]);
      setFeedback(`Created course ${data.course.code}: ${data.course.title}`);
      await reloadCourses();
    } finally {
      setCreating(false);
    }
  }

  async function enrollUsers(
    courseId: string,
    payload: Record<string, unknown>,
    successText: string,
  ) {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to enroll user(s)");
        return;
      }
      const extra =
        data.notFound && data.notFound.length > 0
          ? ` (Not found: ${data.notFound.join(", ")})`
          : "";
      setFeedback(`${successText} (${data.enrolled} updated)${extra}`);
      await Promise.all([loadRoster(courseId), reloadCourses()]);
    } finally {
      setBusyAction(false);
    }
  }

  async function removeUser(courseId: string, userId: string) {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/enrollments?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        await Promise.all([loadRoster(courseId), reloadCourses()]);
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBulkEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse) return;
    const identifiers = bulkIdentifiers
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (identifiers.length === 0) return;
    await enrollUsers(
      activeCourse.id,
      { identifiers, courseRole: "student" },
      "Bulk student enrollment complete",
    );
    setBulkIdentifiers("");
  }

  async function handleCohortEnroll() {
    if (!activeCourse || !selectedCohortId) return;
    await enrollUsers(
      activeCourse.id,
      { cohortId: selectedCohortId, courseRole: "student" },
      "Cohort enrolled",
    );
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/courses/${activeCourse.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: editCode,
          title: editTitle,
          section: editSection || null,
          description: editDesc || null,
          bannerColor: editColor,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to update course");
        return;
      }
      setFeedback("Course settings updated.");
      await reloadCourses();
    } finally {
      setBusyAction(false);
    }
  }

  async function toggleArchive(course: CourseItem) {
    const res = await fetch(`/api/courses/${course.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: !course.isArchived }),
    });
    if (res.ok) {
      await reloadCourses();
    }
  }

  async function regenerateJoinCode(courseId: string) {
    const res = await fetch(`/api/courses/${courseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerateJoinCode: true }),
    });
    if (res.ok) {
      setFeedback("Join code regenerated.");
      await reloadCourses();
    }
  }

  async function deleteCourse(course: CourseItem) {
    if (!confirm(`Delete course ${course.code}: ${course.title}? This cannot be undone.`)) return;
    const res = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
    if (res.ok) {
      setActiveCourse(null);
      setFeedback(`Deleted ${course.code}`);
      await reloadCourses();
    }
  }

  function copyCode(text: string) {
    navigator.clipboard.writeText(text);
    setCopiedCode(text);
    setTimeout(() => setCopiedCode(null), 1500);
  }

  const enrolledIds = useMemo(() => new Set(roster.map((r) => r.userId)), [roster]);
  const rosterProfessors = roster.filter(
    (r) =>
      r.courseRole === "instructor" ||
      r.courseRole === "co_instructor" ||
      r.courseRole === "ta",
  );
  const rosterStudents = roster.filter(
    (r) => r.courseRole === "student" || r.courseRole === "auditor",
  );

  const availableProfessors = facultyCandidates.filter((u) => {
    if (enrolledIds.has(u.id)) return false;
    const q = profSearch.trim().toLowerCase();
    if (!q) return true;
    return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const availableStudents = studentCandidates.filter((u) => {
    if (enrolledIds.has(u.id)) return false;
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.studentRollNo ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code, title, professor..."
              className="w-64 rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-line"
            />
            Show archived
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreate(true);
            setErrorMsg(null);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-on-brand shadow-sm transition-opacity hover:opacity-90"
        >
          <BookPlus className="h-4 w-4" />
          <span>Create Course</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-brand/30 bg-brand-soft px-4 py-2.5 text-sm text-brand-ink">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && !showCreate && !activeCourse && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
          {errorMsg}
        </div>
      )}

      {/* Course grid */}
      {filteredCourses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
          <GraduationCap className="mx-auto mb-3 h-9 w-9 text-muted" />
          <h2 className="text-base font-semibold text-ink">No courses found</h2>
          <p className="mt-1 text-sm text-muted">
            Click &ldquo;Create Course&rdquo; to add a course and assign professors &amp; students.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredCourses.map((c) => (
            <div
              key={c.id}
              className={`flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm ${
                c.isArchived ? "opacity-70" : ""
              }`}
            >
              <div
                className="relative p-4 text-white"
                style={{ backgroundColor: c.bannerColor || "#d97724" }}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider opacity-90">
                  <span>
                    {c.code} {c.section ? `· ${c.section}` : ""}
                  </span>
                  {c.isArchived && (
                    <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px]">
                      Archived
                    </span>
                  )}
                </div>
                <h3 className="mt-1 truncate text-lg font-bold">{c.title}</h3>
                <p className="mt-1 truncate text-xs text-white/90">
                  {c.instructors.length > 0
                    ? `Prof: ${c.instructors.map((i) => i.fullName).join(", ")}`
                    : "No professor assigned yet"}
                </p>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div className="space-y-2 text-xs text-muted">
                  <div className="flex items-center justify-between">
                    <span>Enrolled Students</span>
                    <span className="font-semibold text-ink">{c.studentCount}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Professors / TAs</span>
                    <span className="font-semibold text-ink">{c.instructors.length}</span>
                  </div>
                  {c.joinCode && (
                    <div className="flex items-center justify-between">
                      <span>Join Code</span>
                      <button
                        type="button"
                        onClick={() => copyCode(c.joinCode!)}
                        className="inline-flex items-center gap-1 rounded bg-tile px-2 py-0.5 font-mono font-bold text-ink hover:text-brand"
                      >
                        {c.joinCode}
                        {copiedCode === c.joinCode ? (
                          <Check className="h-3 w-3 text-green-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    onClick={() => openRosterModal(c, "professors")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90"
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>Professors &amp; Students</span>
                  </button>
                  <Link
                    href={`/courses/${c.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-tile px-2.5 py-1.5 text-xs font-medium text-ink hover:border-brand"
                  >
                    <span>Open</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Course Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Create New Course</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-muted hover:bg-tile hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleCreateCourse} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Course Code *</label>
                  <input
                    required
                    placeholder="e.g. IT314"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-muted">Course Title *</label>
                  <input
                    required
                    placeholder="e.g. Software Engineering"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Section</label>
                  <input
                    placeholder="e.g. Batch A"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Department</label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  >
                    <option value="">None</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Term</label>
                  <select
                    value={termId}
                    onChange={(e) => setTermId(e.target.value)}
                    className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  >
                    <option value="">None</option>
                    {terms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Description</label>
                <textarea
                  rows={2}
                  placeholder="Syllabus overview, schedule, or room..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">Theme Color</label>
                <div className="flex flex-wrap items-center gap-2">
                  {BANNER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBannerColor(hex)}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        bannerColor === hex ? "scale-110 border-white ring-2 ring-brand" : "border-transparent"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Assign Professors */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Assign Professors ({selectedInstructors.length} selected)
                </label>
                {facultyCandidates.length === 0 ? (
                  <p className="text-xs text-muted">
                    No faculty accounts exist yet. Create faculty accounts under Admin → Users.
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-line bg-tile p-2">
                    {facultyCandidates.map((f) => {
                      const checked = selectedInstructors.includes(f.id);
                      return (
                        <label
                          key={f.id}
                          className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedInstructors((prev) =>
                                  checked ? prev.filter((id) => id !== f.id) : [...prev, f.id],
                                )
                              }
                            />
                            <span className="font-medium text-ink">{f.fullName}</span>
                            <span className="text-muted">({f.email})</span>
                          </span>
                          <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] uppercase text-brand-ink">
                            {f.role}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Optionally pre-enroll Students */}
              {studentCandidates.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Enroll Students Now (optional · {selectedStudents.length} selected)
                  </label>
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-line bg-tile p-2">
                    {studentCandidates.map((s) => {
                      const checked = selectedStudents.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedStudents((prev) =>
                                  checked ? prev.filter((id) => id !== s.id) : [...prev, s.id],
                                )
                              }
                            />
                            <span className="font-medium text-ink">{s.fullName}</span>
                            <span className="text-muted">({s.email})</span>
                          </span>
                          {s.studentRollNo && (
                            <span className="font-mono text-[11px] text-muted">{s.studentRollNo}</span>
                          )}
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
                  <span>Create Course</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Course Roster & Settings Modal */}
      {activeCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-line bg-surface shadow-2xl">
            <div
              className="flex items-center justify-between p-5 text-white"
              style={{ backgroundColor: activeCourse.bannerColor || "#d97724" }}
            >
              <div>
                <div className="text-xs font-semibold uppercase opacity-90">
                  {activeCourse.code} {activeCourse.section ? `· ${activeCourse.section}` : ""}
                </div>
                <h2 className="text-xl font-bold">{activeCourse.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveCourse(null)}
                className="rounded-lg bg-black/20 p-1.5 hover:bg-black/40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex border-b border-line px-5 pt-3">
              {(
                [
                  { id: "professors", label: `Professors & TAs (${rosterProfessors.length})` },
                  { id: "students", label: `Students (${rosterStudents.length})` },
                  { id: "settings", label: "Course Settings & API" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setModalTab(t.id)}
                  className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                    modalTab === t.id
                      ? "border-brand text-brand"
                      : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="space-y-5 p-6">
              {errorMsg && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {errorMsg}
                </div>
              )}

              {rosterLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-brand" />
                </div>
              ) : modalTab === "professors" ? (
                <div className="space-y-5">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                      Assigned Teaching Staff
                    </h3>
                    {rosterProfessors.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                        No professors assigned to this course yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-line rounded-xl border border-line">
                        {rosterProfessors.map((r) => (
                          <div
                            key={r.userId}
                            className="flex items-center justify-between px-4 py-2.5 text-sm"
                          >
                            <div>
                              <div className="font-medium text-ink">{r.fullName}</div>
                              <div className="text-xs text-muted">{r.email}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
                                {r.courseRole}
                              </span>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => removeUser(activeCourse.id, r.userId)}
                                className="rounded p-1 text-muted hover:bg-tile hover:text-red-500"
                                title="Remove from course"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 rounded-xl border border-line bg-tile/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Add Professor / Co-Instructor / TA
                      </h3>
                      <select
                        value={profRole}
                        onChange={(e) =>
                          setProfRole(e.target.value as "instructor" | "co_instructor" | "ta")
                        }
                        className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink"
                      >
                        <option value="instructor">Instructor (Professor)</option>
                        <option value="co_instructor">Co-Instructor</option>
                        <option value="ta">Teaching Assistant (TA)</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={profSearch}
                      onChange={(e) => setProfSearch(e.target.value)}
                      placeholder="Filter faculty by name or email..."
                      className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                    />
                    <div className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
                      {availableProfessors.length === 0 ? (
                        <div className="p-3 text-center text-xs text-muted">
                          No matching unassigned faculty accounts.
                        </div>
                      ) : (
                        availableProfessors.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-medium text-ink">{u.fullName}</span>
                              <span className="ml-2 text-muted">{u.email}</span>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                enrollUsers(
                                  activeCourse.id,
                                  { userId: u.id, courseRole: profRole },
                                  `Added ${u.fullName}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-on-brand hover:opacity-90"
                            >
                              <UserPlus className="h-3 w-3" />
                              <span>Add</span>
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : modalTab === "students" ? (
                <div className="space-y-5">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                      Enrolled Students ({rosterStudents.length})
                    </h3>
                    {rosterStudents.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                        No students enrolled yet.
                      </p>
                    ) : (
                      <div className="max-h-52 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                        {rosterStudents.map((r) => (
                          <div
                            key={r.userId}
                            className="flex items-center justify-between px-4 py-2 text-sm"
                          >
                            <div>
                              <div className="font-medium text-ink">{r.fullName}</div>
                              <div className="text-xs text-muted">
                                {r.email}
                                {r.studentRollNo ? ` · ${r.studentRollNo}` : ""}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => removeUser(activeCourse.id, r.userId)}
                              className="rounded p-1 text-muted hover:bg-tile hover:text-red-500"
                              title="Remove student"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Directory search & add */}
                  <div className="space-y-2 rounded-xl border border-line bg-tile/50 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Add Students from Directory
                      </h3>
                      {availableStudents.length > 0 && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            enrollUsers(
                              activeCourse.id,
                              {
                                userIds: availableStudents.map((s) => s.id),
                                courseRole: "student",
                              },
                              "Enrolled filtered students",
                            )
                          }
                          className="text-xs font-semibold text-brand hover:underline"
                        >
                          + Add all {availableStudents.length} shown
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Search students by name, email, or roll no..."
                      className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                    />
                    <div className="max-h-40 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
                      {availableStudents.length === 0 ? (
                        <div className="p-3 text-center text-xs text-muted">
                          No matching unassigned students.
                        </div>
                      ) : (
                        availableStudents.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-medium text-ink">{u.fullName}</span>
                              <span className="ml-2 text-muted">{u.email}</span>
                              {u.studentRollNo && (
                                <span className="ml-2 font-mono text-muted">
                                  ({u.studentRollNo})
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                enrollUsers(
                                  activeCourse.id,
                                  { userId: u.id, courseRole: "student" },
                                  `Enrolled ${u.fullName}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-on-brand hover:opacity-90"
                            >
                              <UserPlus className="h-3 w-3" />
                              <span>Enroll</span>
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Bulk enroll by email/roll no & cohort */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <form
                      onSubmit={handleBulkEnroll}
                      className="space-y-2 rounded-xl border border-line bg-tile/50 p-4"
                    >
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Bulk Add by Email or Roll No
                      </h3>
                      <textarea
                        rows={3}
                        value={bulkIdentifiers}
                        onChange={(e) => setBulkIdentifiers(e.target.value)}
                        placeholder={"student1@dau.ac.in\n202401001, student2@dau.ac.in"}
                        className="w-full rounded-lg border border-line bg-surface p-2 font-mono text-xs text-ink"
                      />
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90"
                      >
                        Bulk Enroll Students
                      </button>
                    </form>

                    <div className="space-y-2 rounded-xl border border-line bg-tile/50 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Enroll Entire Cohort
                      </h3>
                      <select
                        value={selectedCohortId}
                        onChange={(e) => setSelectedCohortId(e.target.value)}
                        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
                      >
                        <option value="">Select cohort...</option>
                        {cohorts.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyAction || !selectedCohortId}
                        onClick={handleCohortEnroll}
                        className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand disabled:opacity-50"
                      >
                        Enroll Cohort
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <form onSubmit={handleSaveSettings} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted">Code</label>
                        <input
                          required
                          value={editCode}
                          onChange={(e) => setEditCode(e.target.value)}
                          className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-medium text-muted">Title</label>
                        <input
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted">Section</label>
                        <input
                          value={editSection}
                          onChange={(e) => setEditSection(e.target.value)}
                          className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted">Color</label>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {BANNER_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => setEditColor(hex)}
                              className={`h-6 w-6 rounded-full border-2 ${
                                editColor === hex ? "border-white ring-2 ring-brand" : "border-transparent"
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted">Description</label>
                      <textarea
                        rows={2}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => regenerateJoinCode(activeCourse.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>New Join Code</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleArchive(activeCourse)}
                          className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          <span>{activeCourse.isArchived ? "Unarchive" : "Archive"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCourse(activeCourse)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-on-brand hover:opacity-90"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>

                  <div className="rounded-xl border border-line bg-tile p-4">
                    <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink">
                      <Code2 className="h-4 w-4 text-brand" />
                      <span>Programmatic Enrollment REST API</span>
                    </div>
                    <pre className="overflow-x-auto text-[11px] text-muted">
{`POST /api/courses/${activeCourse.id}/enrollments
# or POST /api/admin/courses/${activeCourse.id}/enrollments
{ "identifiers": ["student1@dau.ac.in", "202401002"], "courseRole": "student" }
{ "userId": "<faculty-uuid>", "courseRole": "instructor" }`}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
