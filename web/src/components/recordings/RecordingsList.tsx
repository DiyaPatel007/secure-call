"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Download, Loader2, PlayCircle, Trash2, Video } from "lucide-react";
import { formatDuration, formatSize } from "@/lib/recordings/format";

export type RecordingItem = {
  id: string;
  title: string;
  kind: string;
  status: "recording" | "processing" | "ready" | "failed";
  sizeBytes: number;
  durationSeconds: number | null;
  startedAt: string;
  courseId: string | null;
  courseCode: string | null;
  courseTitle: string | null;
  createdByName: string | null;
  canDelete: boolean;
};

const STATUS: Record<RecordingItem["status"], { label: string; cls: string }> = {
  recording: { label: "Recording now", cls: "bg-red-600 text-white" },
  processing: { label: "Processing…", cls: "bg-tile text-muted" },
  ready: { label: "Ready", cls: "bg-emerald-600/15 text-emerald-500 light:text-emerald-700" },
  failed: { label: "Failed", cls: "bg-red-600/15 text-red-500" },
};

export function RecordingsList({ courseId }: { courseId?: string }) {
  const [items, setItems] = useState<RecordingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/recordings${courseId ? `?courseId=${courseId}` : ""}`).catch(() => null);
    if (!res?.ok) {
      setError("Could not load recordings.");
      return;
    }
    setItems((await res.json()).recordings);
  }, [courseId]);

  // Load once, then refresh every 10 s while something is still recording or processing.
  const busy = items?.some((r) => r.status === "recording" || r.status === "processing") ?? false;
  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = busy ? setInterval(load, 10_000) : undefined;
    return () => {
      clearTimeout(first);
      if (timer) clearInterval(timer);
    };
  }, [load, busy]);

  async function remove(r: RecordingItem) {
    if (!window.confirm(`Delete the recording "${r.title}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/recordings/${r.id}`, { method: "DELETE" });
    if (res.ok) setItems((prev) => prev?.filter((x) => x.id !== r.id) ?? null);
    else setError((await res.json().catch(() => ({}))).error ?? "Could not delete.");
  }

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!items) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading recordings…
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
        <Video className="mx-auto mb-2 h-6 w-6" />
        No recordings yet. The host starts one with the record button during a meeting or live class.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {items.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {r.status === "ready" ? (
                <Link href={`/recordings/${r.id}`} className="truncate font-semibold text-ink hover:text-brand-ink">
                  {r.title}
                </Link>
              ) : (
                <span className="truncate font-semibold text-ink">{r.title}</span>
              )}
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${STATUS[r.status].cls}`}>
                {STATUS[r.status].label}
              </span>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
              <span>{new Date(r.startedAt).toLocaleString()}</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {formatDuration(r.durationSeconds)}
              </span>
              {r.status === "ready" && <span>{formatSize(r.sizeBytes)}</span>}
              {r.courseCode ? <span>{r.courseCode}: {r.courseTitle}</span> : <span>Meeting</span>}
              {r.createdByName && <span>by {r.createdByName}</span>}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {r.status === "ready" && (
              <>
                <Link
                  href={`/recordings/${r.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:opacity-90"
                >
                  <PlayCircle className="h-3.5 w-3.5" /> Watch
                </Link>
                <a
                  href={`/api/recordings/${r.id}/media?download=1`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              </>
            )}
            {r.canDelete && r.status !== "recording" && (
              <button
                type="button"
                onClick={() => remove(r)}
                aria-label={`Delete ${r.title}`}
                title="Delete"
                className="rounded-lg p-1.5 text-muted hover:bg-tile hover:text-red-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
