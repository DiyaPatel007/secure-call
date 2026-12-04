"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FolderPlus,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { FileAttachments, FilePicker, formatBytes, uploadFilesTo, type AttachedFile } from "./FileAttachments";

type TopicItem = {
  id: string;
  title: string;
  description: string | null;
  position: number;
};

type MaterialItem = {
  id: string;
  topicId: string | null;
  title: string;
  descriptionMd: string | null;
  externalLinks: Array<{ label: string; url: string }>;
  createdAt: string;
};

type AssignmentItem = {
  id: string;
  topicId: string | null;
  title: string;
  instructionsMd: string | null;
  maxPoints: number;
  dueAt: string | null;
  submissionMode: string;
  turnedInCount: number;
  gradedCount: number;
  mySubmission: {
    id: string;
    status: string;
    textContent: string | null;
    linkUrl: string | null;
    score: number | null;
    feedbackMd: string | null;
    submittedAt: string | null;
  } | null;
};

type RosterSubmission = {
  studentId: string;
  fullName: string;
  email: string;
  studentRollNo: string | null;
  submissionId: string | null;
  status: string;
  textContent: string | null;
  linkUrl: string | null;
  submittedAt: string | null;
  score: number | null;
  feedbackMd: string | null;
};

export function CourseClassworkClient({
  courseId,
  canManage,
  topics: initialTopics,
  materials: initialMaterials,
  assignments: initialAssignments,
}: {
  courseId: string;
  canManage: boolean;
  topics: TopicItem[];
  materials: MaterialItem[];
  assignments: AssignmentItem[];
}) {
  const router = useRouter();
  const [topics, setTopics] = useState(initialTopics);
  const [materials, setMaterials] = useState(initialMaterials);
  const [assignments, setAssignments] = useState(initialAssignments);
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create modals (Professor)
  const [modalKind, setModalKind] = useState<"topic" | "material" | "assignment" | null>(null);
  const [busy, setBusy] = useState(false);

  // Topic form
  const [topicTitle, setTopicTitle] = useState("");
  const [topicDesc, setTopicDesc] = useState("");

  // Material form
  const [matTitle, setMatTitle] = useState("");
  const [matTopicId, setMatTopicId] = useState("");
  const [matDesc, setMatDesc] = useState("");
  const [matLinkLabel, setMatLinkLabel] = useState("");
  const [matLinkUrl, setMatLinkUrl] = useState("");
  const [matFiles, setMatFiles] = useState<File[]>([]);

  // Assignment form
  const [asgTitle, setAsgTitle] = useState("");
  const [asgTopicId, setAsgTopicId] = useState("");
  const [asgInstructions, setAsgInstructions] = useState("");
  const [asgPoints, setAsgPoints] = useState("100");
  const [asgDueAt, setAsgDueAt] = useState("");
  const [asgFiles, setAsgFiles] = useState<File[]>([]);

  // Student assignment detail modal
  const [activeStudentAssignment, setActiveStudentAssignment] =
    useState<AssignmentItem | null>(null);
  const [subText, setSubText] = useState("");
  const [subLink, setSubLink] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Professor grading modal
  const [gradingAssignment, setGradingAssignment] = useState<AssignmentItem | null>(null);
  const [rosterSubs, setRosterSubs] = useState<RosterSubmission[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [scoreInputs, setScoreInputs] = useState<Record<string, string>>({});
  const [feedbackInputs, setFeedbackInputs] = useState<Record<string, string>>({});
  const [savingGradeId, setSavingGradeId] = useState<string | null>(null);
  const [subFilesByStudent, setSubFilesByStudent] = useState<Record<string, AttachedFile[]>>({});

  async function refreshAll() {
    router.refresh();
    const [tRes, mRes, aRes] = await Promise.all([
      fetch(`/api/courses/${courseId}/topics`),
      fetch(`/api/courses/${courseId}/materials`),
      fetch(`/api/courses/${courseId}/assignments`),
    ]);
    if (tRes.ok) {
      const d = await tRes.json();
      setTopics(d.topics ?? []);
    }
    if (mRes.ok) {
      const d = await mRes.json();
      setMaterials(d.materials ?? []);
    }
    if (aRes.ok) {
      const d = await aRes.json();
      if (d.assignments) {
        setAssignments((prev) =>
          d.assignments.map((a: AssignmentItem) => {
            const old = prev.find((p) => p.id === a.id);
            return {
              ...a,
              turnedInCount: old?.turnedInCount ?? 0,
              gradedCount: old?.gradedCount ?? 0,
              mySubmission: old?.mySubmission ?? null,
            };
          }),
        );
      }
    }
  }

  async function handleCreateTopic(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/topics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: topicTitle, description: topicDesc || null }),
      });
      if (!res.ok) {
        const d = await res.json();
        setErrorMsg(d.error ?? "Failed to create topic");
        return;
      }
      setTopicTitle("");
      setTopicDesc("");
      setModalKind(null);
      setFeedback("Topic created.");
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateMaterial(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const links =
        matLinkUrl.trim().length > 0
          ? [{ label: matLinkLabel.trim() || matLinkUrl.trim(), url: matLinkUrl.trim() }]
          : [];
      const res = await fetch(`/api/courses/${courseId}/materials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: matTitle,
          topicId: matTopicId || null,
          descriptionMd: matDesc || null,
          externalLinks: links,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        setErrorMsg(d.error ?? "Failed to create material");
        return;
      }
      const { material } = await res.json();
      const uploadError = await uploadFilesTo(courseId, "material", { materialId: material.id }, matFiles);
      if (uploadError) {
        setErrorMsg(`Material created, but ${uploadError}. Attach the file again from the material card.`);
        await refreshAll();
        return;
      }
      setMatFiles([]);
      setMatTitle("");
      setMatTopicId("");
      setMatDesc("");
      setMatLinkLabel("");
      setMatLinkUrl("");
      setModalKind(null);
      setFeedback("Material published.");
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: asgTitle,
          topicId: asgTopicId || null,
          instructionsMd: asgInstructions || null,
          maxPoints: Number(asgPoints) || 100,
          dueAt: asgDueAt ? new Date(asgDueAt).toISOString() : null,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        setErrorMsg(d.error ?? "Failed to create assignment");
        return;
      }
      const { assignment } = await res.json();
      const uploadError = await uploadFilesTo(courseId, "assignment", { assignmentId: assignment.id }, asgFiles);
      if (uploadError) {
        setErrorMsg(`Assignment created, but ${uploadError}. Attach the file again from the assignment card.`);
        await refreshAll();
        return;
      }
      setAsgFiles([]);
      setAsgTitle("");
      setAsgTopicId("");
      setAsgInstructions("");
      setAsgPoints("100");
      setAsgDueAt("");
      setModalKind(null);
      setFeedback("Assignment posted to class.");
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMaterial(id: string) {
    await fetch(`/api/courses/${courseId}/materials?materialId=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setMaterials((prev) => prev.filter((m) => m.id !== id));
  }

  async function handleDeleteAssignment(id: string) {
    if (!confirm("Delete this assignment and all its submissions?")) return;
    await fetch(`/api/courses/${courseId}/assignments?assignmentId=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setAssignments((prev) => prev.filter((a) => a.id !== id));
  }

  function openStudentModal(a: AssignmentItem) {
    setActiveStudentAssignment(a);
    setSubText(a.mySubmission?.textContent ?? "");
    setSubLink(a.mySubmission?.linkUrl ?? "");
    setErrorMsg(null);
  }

  async function handleStudentSubmit(action: "turn_in" | "unsubmit") {
    if (!activeStudentAssignment) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/assignments/${activeStudentAssignment.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          textContent: subText,
          linkUrl: subLink,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Submission failed");
        return;
      }
      const updatedSub = data.submission;
      setAssignments((prev) =>
        prev.map((item) =>
          item.id === activeStudentAssignment.id
            ? { ...item, mySubmission: updatedSub }
            : item,
        ),
      );
      setActiveStudentAssignment((prev) =>
        prev ? { ...prev, mySubmission: updatedSub } : null,
      );
      setFeedback(action === "turn_in" ? "Assignment submitted." : "Submission returned to draft.");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function openGradingModal(a: AssignmentItem) {
    setGradingAssignment(a);
    setLoadingSubs(true);
    setErrorMsg(null);
    try {
      const [res, filesRes] = await Promise.all([
        fetch(`/api/assignments/${a.id}/submissions`),
        fetch(`/api/courses/${courseId}/files?purpose=submission&assignmentId=${a.id}`),
      ]);
      const byStudent: Record<string, AttachedFile[]> = {};
      if (filesRes.ok) {
        for (const f of ((await filesRes.json()).files ?? []) as AttachedFile[]) {
          (byStudent[f.uploadedBy] ??= []).push(f);
        }
      }
      setSubFilesByStudent(byStudent);
      const data = await res.json();
      if (res.ok && data.rosterSubmissions) {
        setRosterSubs(data.rosterSubmissions);
        const scores: Record<string, string> = {};
        const feedbacks: Record<string, string> = {};
        for (const r of data.rosterSubmissions as RosterSubmission[]) {
          scores[r.studentId] = r.score != null ? String(r.score) : "";
          feedbacks[r.studentId] = r.feedbackMd ?? "";
        }
        setScoreInputs(scores);
        setFeedbackInputs(feedbacks);
      }
    } finally {
      setLoadingSubs(false);
    }
  }

  async function handleSaveGrade(studentId: string, submissionId: string | null) {
    if (!gradingAssignment) return;
    const rawScore = scoreInputs[studentId];
    const numericScore = Number(rawScore);
    if (rawScore === "" || Number.isNaN(numericScore) || numericScore < 0) {
      setErrorMsg("Enter a valid non-negative score.");
      return;
    }
    if (numericScore > gradingAssignment.maxPoints) {
      setErrorMsg(`The score can be at most ${gradingAssignment.maxPoints}.`);
      return;
    }
    setSavingGradeId(studentId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/assignments/${gradingAssignment.id}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId,
          studentId,
          score: Math.round(numericScore),
          feedbackMd: feedbackInputs[studentId] || null,
          returnToStudent: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to save grade");
        return;
      }
      setRosterSubs((prev) =>
        prev.map((r) =>
          r.studentId === studentId
            ? {
                ...r,
                submissionId: data.submission?.id ?? r.submissionId,
                status: "returned",
                score: data.submission?.score ?? Math.round(numericScore),
                feedbackMd: data.submission?.feedbackMd ?? feedbackInputs[studentId],
              }
            : r,
        ),
      );
      setFeedback("Grade returned to student.");
      router.refresh();
    } finally {
      setSavingGradeId(null);
    }
  }

  const visibleTopics =
    topicFilter === "all" ? topics : topics.filter((t) => t.id === topicFilter);
  const ungroupedMaterials =
    topicFilter === "all" || topicFilter === "ungrouped"
      ? materials.filter((m) => !m.topicId)
      : [];
  const ungroupedAssignments =
    topicFilter === "all" || topicFilter === "ungrouped"
      ? assignments.filter((a) => !a.topicId)
      : [];

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTopicFilter("all")}
            className={`rounded-sm px-3 py-1 text-xs font-medium ${
              topicFilter === "all"
                ? "bg-brand text-on-brand"
                : "border border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            All Topics
          </button>
          {topics.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTopicFilter(t.id)}
              className={`rounded-sm px-3 py-1 text-xs font-medium ${
                topicFilter === t.id
                  ? "bg-brand text-on-brand"
                  : "border border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {t.title}
            </button>
          ))}
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setModalKind("assignment")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-on-brand hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Assignment</span>
            </button>
            <button
              type="button"
              onClick={() => setModalKind("material")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:border-brand"
            >
              <BookOpen className="h-3.5 w-3.5 text-brand" />
              <span>Material</span>
            </button>
            <button
              type="button"
              onClick={() => setModalKind("topic")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:border-brand"
            >
              <FolderPlus className="h-3.5 w-3.5 text-brand" />
              <span>Topic</span>
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-brand/30 bg-brand-soft px-4 py-2 text-xs text-brand-ink">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {topics.length === 0 && materials.length === 0 && assignments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center text-sm text-muted">
          {canManage
            ? "Create a Topic, Material, or Assignment to organize your classwork."
            : "No classwork materials or assignments published yet."}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Ungrouped items */}
          {(ungroupedAssignments.length > 0 || ungroupedMaterials.length > 0) && (
            <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
              <h2 className="text-base font-semibold text-ink">General Classwork</h2>
              <div className="space-y-2.5">
                {ungroupedAssignments.map((a) => (
                  <AssignmentCard
                    key={a.id}
                    courseId={courseId}
                    a={a}
                    canManage={canManage}
                    onGrade={() => openGradingModal(a)}
                    onStudentOpen={() => openStudentModal(a)}
                    onDelete={() => handleDeleteAssignment(a.id)}
                  />
                ))}
                {ungroupedMaterials.map((m) => (
                  <MaterialCard
                    key={m.id}
                    courseId={courseId}
                    m={m}
                    canManage={canManage}
                    onDelete={() => handleDeleteMaterial(m.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Topic sections */}
          {visibleTopics.map((t) => {
            const tMaterials = materials.filter((m) => m.topicId === t.id);
            const tAssignments = assignments.filter((a) => a.topicId === t.id);
            return (
              <section key={t.id} className="space-y-3 rounded-2xl border border-line bg-surface p-5">
                <div className="border-b border-line pb-2.5">
                  <h2 className="text-lg font-semibold text-ink">{t.title}</h2>
                  {t.description && <p className="mt-0.5 text-xs text-muted">{t.description}</p>}
                </div>

                {tMaterials.length === 0 && tAssignments.length === 0 ? (
                  <p className="py-2 text-xs text-muted">No items in this topic yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {tAssignments.map((a) => (
                      <AssignmentCard
                        key={a.id}
                        courseId={courseId}
                        a={a}
                        canManage={canManage}
                        onGrade={() => openGradingModal(a)}
                        onStudentOpen={() => openStudentModal(a)}
                        onDelete={() => handleDeleteAssignment(a.id)}
                      />
                    ))}
                    {tMaterials.map((m) => (
                      <MaterialCard
                        key={m.id}
                        courseId={courseId}
                            m={m}
                        canManage={canManage}
                        onDelete={() => handleDeleteMaterial(m.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Professor Create Modal */}
      {modalKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">
                {modalKind === "topic"
                  ? "Create Topic"
                  : modalKind === "material"
                    ? "Post Course Material"
                    : "Create Assignment"}
              </h2>
              <button
                type="button"
                onClick={() => setModalKind(null)}
                className="rounded-lg p-1 text-muted hover:bg-tile hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {errorMsg}
              </div>
            )}

            {modalKind === "topic" && (
              <form onSubmit={handleCreateTopic} className="space-y-3">
                <input
                  required
                  placeholder="Topic Title (e.g. Week 1: Introduction)"
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
                <textarea
                  rows={2}
                  placeholder="Description (optional)"
                  value={topicDesc}
                  onChange={(e) => setTopicDesc(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalKind(null)}
                    className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand"
                  >
                    Create Topic
                  </button>
                </div>
              </form>
            )}

            {modalKind === "material" && (
              <form onSubmit={handleCreateMaterial} className="space-y-3">
                <input
                  required
                  placeholder="Material Title (e.g. Lecture 1 Slides)"
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
                <select
                  value={matTopicId}
                  onChange={(e) => setMatTopicId(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                >
                  <option value="">No Topic</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  placeholder="Notes or reading guide..."
                  value={matDesc}
                  onChange={(e) => setMatDesc(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    placeholder="Link label (optional)"
                    value={matLinkLabel}
                    onChange={(e) => setMatLinkLabel(e.target.value)}
                    className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  />
                  <input
                    type="url"
                    placeholder="https://... (optional)"
                    value={matLinkUrl}
                    onChange={(e) => setMatLinkUrl(e.target.value)}
                    className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  />
                </div>
                <FilePicker files={matFiles} onChange={setMatFiles} label="Attach lecture files (slides, PDFs, notes)" />
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalKind(null)}
                    className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand"
                  >
                    Publish Material
                  </button>
                </div>
              </form>
            )}

            {modalKind === "assignment" && (
              <form onSubmit={handleCreateAssignment} className="space-y-3">
                <input
                  required
                  placeholder="Assignment Title"
                  value={asgTitle}
                  onChange={(e) => setAsgTitle(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={asgTopicId}
                    onChange={(e) => setAsgTopicId(e.target.value)}
                    className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  >
                    <option value="">No Topic</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    placeholder="Max Points"
                    value={asgPoints}
                    onChange={(e) => setAsgPoints(e.target.value)}
                    className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  />
                  <input
                    type="datetime-local"
                    value={asgDueAt}
                    onChange={(e) => setAsgDueAt(e.target.value)}
                    className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                  />
                </div>
                <textarea
                  rows={4}
                  placeholder="Instructions for students..."
                  value={asgInstructions}
                  onChange={(e) => setAsgInstructions(e.target.value)}
                  className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
                />
                <FilePicker files={asgFiles} onChange={setAsgFiles} label="Attach files for students (question paper, data)" />
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalKind(null)}
                    className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand"
                  >
                    Assign
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Student Work Submission Modal */}
      {activeStudentAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink">{activeStudentAssignment.title}</h2>
                <div className="mt-1 text-xs text-muted">
                  {activeStudentAssignment.maxPoints} points
                  {activeStudentAssignment.dueAt
                    ? ` · Due ${new Date(activeStudentAssignment.dueAt).toLocaleString()}`
                    : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStudentAssignment(null)}
                className="rounded-lg p-1 text-muted hover:bg-tile"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {activeStudentAssignment.instructionsMd && (
              <div className="rounded-xl bg-tile/70 p-3.5 text-sm whitespace-pre-wrap text-ink/90">
                {activeStudentAssignment.instructionsMd}
              </div>
            )}

            <FileAttachments
              courseId={courseId}
              purpose="assignment"
              assignmentId={activeStudentAssignment.id}
              canUpload={false}
              canDelete={false}
            />

            {activeStudentAssignment.mySubmission?.status === "returned" && (
              <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-sm">
                <div className="font-semibold text-green-500">
                  Returned Grade: {activeStudentAssignment.mySubmission.score ?? 0} /{" "}
                  {activeStudentAssignment.maxPoints}
                </div>
                {activeStudentAssignment.mySubmission.feedbackMd && (
                  <p className="mt-1 text-xs text-ink">
                    Feedback: {activeStudentAssignment.mySubmission.feedbackMd}
                  </p>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">Your Work</h3>
                <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
                  {activeStudentAssignment.mySubmission?.status ?? "assigned"}
                </span>
              </div>
              <textarea
                rows={4}
                placeholder="Write your answer, notes, or code snippet..."
                value={subText}
                onChange={(e) => setSubText(e.target.value)}
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
              <input
                type="url"
                placeholder="Attach link (Google Doc, GitHub PR, Drive URL)..."
                value={subLink}
                onChange={(e) => setSubLink(e.target.value)}
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
              <FileAttachments
                courseId={courseId}
                purpose="submission"
                assignmentId={activeStudentAssignment.id}
                canUpload={activeStudentAssignment.mySubmission?.status !== "returned"}
                canDelete={activeStudentAssignment.mySubmission?.status !== "returned"}
              />
              <p className="text-[11px] text-muted">
                Files are saved as soon as they upload. Press Turn In (or Resubmit) when your work is complete.
              </p>
              <div className="flex justify-end gap-2">
                {(activeStudentAssignment.mySubmission?.status === "turned_in" ||
                  activeStudentAssignment.mySubmission?.status === "late") && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleStudentSubmit("unsubmit")}
                    className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink hover:bg-tile"
                  >
                    Unsubmit
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleStudentSubmit("turn_in")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {activeStudentAssignment.mySubmission?.status === "turned_in" ||
                    activeStudentAssignment.mySubmission?.status === "late"
                      ? "Resubmit"
                      : "Turn In"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Professor Review & Grading Modal */}
      {gradingAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-ink">
                  Student Submissions: {gradingAssignment.title}
                </h2>
                <p className="text-xs text-muted">
                  Max Points: {gradingAssignment.maxPoints}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGradingAssignment(null)}
                className="rounded-lg p-1 text-muted hover:bg-tile"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {errorMsg}
              </div>
            )}

            {loadingSubs ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
              </div>
            ) : rosterSubs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                No students enrolled in this course yet.
              </p>
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line">
                {rosterSubs.map((r) => (
                  <div key={r.studentId} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-ink">{r.fullName}</span>
                        {r.studentRollNo && (
                          <span className="ml-2 font-mono text-xs text-muted">
                            {r.studentRollNo}
                          </span>
                        )}
                      </div>
                      <span className="rounded bg-tile px-2 py-0.5 text-xs font-medium uppercase text-muted">
                        {r.status}
                      </span>
                    </div>

                    {(subFilesByStudent[r.studentId]?.length ?? 0) > 0 && (
                      <ul className="flex flex-wrap gap-2">
                        {subFilesByStudent[r.studentId].map((f) => (
                          <li key={f.id}>
                            <a
                              href={`/api/files/${f.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-brand hover:border-brand"
                            >
                              <span>{f.fileName}</span>
                              <span className="text-muted">{formatBytes(f.sizeBytes)}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}

                    {(r.textContent || r.linkUrl) && (
                      <div className="rounded-lg bg-tile/70 p-3 text-xs space-y-1">
                        {r.textContent && (
                          <p className="whitespace-pre-wrap text-ink">{r.textContent}</p>
                        )}
                        {r.linkUrl && (
                          <a
                            href={r.linkUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-brand underline"
                          >
                            <span>{r.linkUrl}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={gradingAssignment.maxPoints}
                        placeholder={`Score / ${gradingAssignment.maxPoints}`}
                        value={scoreInputs[r.studentId] ?? ""}
                        onChange={(e) =>
                          setScoreInputs((prev) => ({
                            ...prev,
                            [r.studentId]: e.target.value,
                          }))
                        }
                        className="w-28 rounded-lg border border-line bg-tile px-2.5 py-1.5 text-xs text-ink"
                      />
                      <input
                        type="text"
                        placeholder="Feedback for student..."
                        value={feedbackInputs[r.studentId] ?? ""}
                        onChange={(e) =>
                          setFeedbackInputs((prev) => ({
                            ...prev,
                            [r.studentId]: e.target.value,
                          }))
                        }
                        className="flex-1 rounded-lg border border-line bg-tile px-2.5 py-1.5 text-xs text-ink"
                      />
                      <button
                        type="button"
                        disabled={savingGradeId === r.studentId}
                        onClick={() => handleSaveGrade(r.studentId, r.submissionId)}
                        className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
                      >
                        {savingGradeId === r.studentId ? "Saving..." : "Return Grade"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AssignmentCard({
  courseId,
  a,
  canManage,
  onGrade,
  onStudentOpen,
  onDelete,
}: {
  courseId: string;
  a: AssignmentItem;
  canManage: boolean;
  onGrade: () => void;
  onStudentOpen: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-tile/50 px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-brand-soft p-2 text-brand">
          <ClipboardList className="h-4 w-4" />
        </div>
        <div>
          <div className="text-sm font-semibold text-ink">{a.title}</div>
          <div className="mt-0.5 text-xs text-muted">
            {a.maxPoints} pts
            {a.dueAt ? ` · Due ${new Date(a.dueAt).toLocaleString()}` : ""}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {canManage ? (
          <>
            <span className="text-xs text-muted">
              {a.turnedInCount} turned in · {a.gradedCount} graded
            </span>
            <button
              type="button"
              onClick={onGrade}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90"
            >
              Review &amp; Grade
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-red-500"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onStudentOpen}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand"
          >
            {a.mySubmission?.status === "returned" ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                <span>
                  {a.mySubmission.score ?? 0}/{a.maxPoints} · View
                </span>
              </>
            ) : a.mySubmission?.status === "turned_in" || a.mySubmission?.status === "late" ? (
              <span>Turned in · Edit</span>
            ) : (
              <span>Open &amp; Submit</span>
            )}
          </button>
        )}
      </div>
      {canManage && (
        <div className="w-full pl-11">
          <FileAttachments
            courseId={courseId}
            purpose="assignment"
            assignmentId={a.id}
            canUpload
            canDelete
          />
        </div>
      )}
    </div>
  );
}

function MaterialCard({
  courseId,
  m,
  canManage,
  onDelete,
}: {
  courseId: string;
  m: MaterialItem;
  canManage: boolean;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-tile/30 px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-tile p-2 text-muted">
          <BookOpen className="h-4 w-4" />
        </div>
        <div>
          <div className="text-sm font-medium text-ink">{m.title}</div>
          {m.descriptionMd && (
            <p className="mt-0.5 whitespace-pre-wrap text-xs text-muted">{m.descriptionMd}</p>
          )}
          {m.externalLinks && m.externalLinks.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {m.externalLinks.map((lnk, idx) => (
                <a
                  key={idx}
                  href={lnk.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-brand hover:border-brand"
                >
                  <span>{lnk.label}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ))}
            </div>
          )}
          <div className="mt-2">
            <FileAttachments
              courseId={courseId}
              purpose="material"
              materialId={m.id}
              canUpload={canManage}
              canDelete={canManage}
            />
          </div>
        </div>
      </div>
      {canManage && (
        <button
          type="button"
          onClick={onDelete}
          className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-red-500"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
