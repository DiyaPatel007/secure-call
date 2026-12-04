"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { NotebookPen, Plus, Trash2 } from "lucide-react";

type Note = {
  id: string;
  title: string;
  bodyMd: string;
  courseId: string | null;
  courseCode: string | null;
  updatedAt: string;
};

type Course = { id: string; code: string; title: string };

const field = "w-full rounded-md border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none";

export function NotesClient({ courses }: { courses: Course[] }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; bodyMd: string; courseId: string }>({ title: "", bodyMd: "", courseId: "" });
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [error, setError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notes")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setNotes(d.notes ?? []);
        if (d.notes?.length) open(d.notes[0]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const active = notes?.find((n) => n.id === activeId) ?? null;
  const visible = useMemo(
    () => (notes ?? []).filter((n) => filter === "all" || (filter === "none" ? !n.courseId : n.courseId === filter)),
    [notes, filter],
  );

  function open(n: Note) {
    setActiveId(n.id);
    setDraft({ title: n.title, bodyMd: n.bodyMd, courseId: n.courseId ?? "" });
    setSaveState("saved");
    setError(null);
  }

  async function create() {
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Untitled note",
        bodyMd: "",
        courseId: filter !== "all" && filter !== "none" ? filter : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not create a note");
      return;
    }
    const course = courses.find((c) => c.id === data.note.courseId);
    const note: Note = { ...data.note, courseCode: course?.code ?? null };
    setNotes((list) => [note, ...(list ?? [])]);
    open(note);
  }

  async function save(next: typeof draft) {
    if (!activeId) return;
    setSaveState("saving");
    const res = await fetch(`/api/notes/${activeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: next.title || "Untitled note", bodyMd: next.bodyMd, courseId: next.courseId || null }),
    });
    const data = await res.json();
    if (!res.ok) {
      setSaveState("error");
      setError(data.error ?? "Could not save");
      return;
    }
    setSaveState("saved");
    setError(null);
    const course = courses.find((c) => c.id === data.note.courseId);
    setNotes((list) => (list ?? []).map((n) => (n.id === activeId ? { ...n, ...data.note, courseCode: course?.code ?? null } : n)));
  }

  // Saves automatically a second after you stop typing.
  function change(patch: Partial<typeof draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    setSaveState("unsaved");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(next), 1000);
  }

  async function remove() {
    if (!activeId || !window.confirm("Delete this note?")) return;
    await fetch(`/api/notes/${activeId}`, { method: "DELETE" });
    const rest = (notes ?? []).filter((n) => n.id !== activeId);
    setNotes(rest);
    if (rest.length) open(rest[0]);
    else setActiveId(null);
  }

  return (
    <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
      <aside className="space-y-3">
        <div className="flex gap-2">
          <select className={field} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter notes by course">
            <option value="all">All notes</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
            <option value="none">Not linked to a course</option>
          </select>
          <button
            type="button"
            onClick={create}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand px-3 text-sm font-semibold text-on-brand hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> New
          </button>
        </div>
        {notes === null ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">No notes here yet.</p>
        ) : (
          <ul className="max-h-[65vh] space-y-1 overflow-y-auto">
            {visible.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => open(n)}
                  className={`w-full rounded-md border px-3 py-2 text-left ${
                    n.id === activeId ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-tile"
                  }`}
                >
                  <div className="truncate text-sm font-medium text-ink">{n.id === activeId ? draft.title || "Untitled note" : n.title}</div>
                  <div className="text-xs text-muted">
                    {n.courseCode ? `${n.courseCode} · ` : ""}
                    {new Date(n.updatedAt).toLocaleDateString()}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section className="space-y-3 rounded-md border border-line bg-surface p-5">
        {!active ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-sm text-muted">
            <NotebookPen className="h-8 w-8" />
            Create a note to start writing.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${field} flex-1 font-semibold`}
                value={draft.title}
                onChange={(e) => change({ title: e.target.value })}
                placeholder="Title"
                aria-label="Note title"
              />
              <select
                className={`${field} w-auto`}
                value={draft.courseId}
                onChange={(e) => change({ courseId: e.target.value })}
                aria-label="Course"
              >
                <option value="">No course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}: {c.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={remove}
                className="rounded-md p-2 text-muted hover:bg-tile hover:text-red-500"
                aria-label="Delete note"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <textarea
              className={`${field} min-h-[40vh] font-mono text-[13px] leading-relaxed`}
              value={draft.bodyMd}
              onChange={(e) => change({ bodyMd: e.target.value })}
              placeholder="Write your notes here…"
              aria-label="Note text"
            />
            <span className="text-xs text-muted">
              {saveState === "saving" ? "Saving…" : saveState === "unsaved" ? "Unsaved changes" : saveState === "error" ? "Not saved" : "Saved"}
            </span>
            {error && <div className="text-sm text-red-500">{error}</div>}
          </>
        )}
      </section>
    </div>
  );
}
