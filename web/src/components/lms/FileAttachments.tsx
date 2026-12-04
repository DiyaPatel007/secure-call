"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileText, Loader2, Paperclip, Trash2 } from "lucide-react";

export type AttachedFile = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedByName: string | null;
};

const ACCEPT =
  ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.txt,.md,.csv,.png,.jpg,.jpeg,.zip,.c,.cpp,.h,.java,.py,.js,.ts,.ipynb";

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Lists the files attached to a material, an assignment or a student's submission, and lets
 * allowed users upload or remove them.
 */
export function FileAttachments({
  courseId,
  purpose,
  materialId,
  assignmentId,
  uploaderId,
  canUpload,
  canDelete,
  emptyText,
}: {
  courseId: string;
  purpose: "material" | "assignment" | "submission";
  materialId?: string;
  assignmentId?: string;
  /** Show only files uploaded by this user (a teacher looking at one student's work). */
  uploaderId?: string;
  canUpload: boolean;
  canDelete: boolean;
  emptyText?: string;
}) {
  const [files, setFiles] = useState<AttachedFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const query = new URLSearchParams({ purpose });
  if (materialId) query.set("materialId", materialId);
  if (assignmentId) query.set("assignmentId", assignmentId);
  const listUrl = `/api/courses/${courseId}/files?${query}`;

  const refresh = useCallback(async () => {
    const res = await fetch(listUrl);
    if (!res.ok) return;
    const data = await res.json();
    const list: AttachedFile[] = (data.files ?? []).filter(
      (f: AttachedFile) => !uploaderId || f.uploadedBy === uploaderId,
    );
    setFiles(list);
  }, [listUrl, uploaderId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list once the card is shown
    void refresh();
  }, [refresh]);

  async function upload(list: FileList | null) {
    if (!list || list.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const err = await uploadFilesTo(courseId, purpose, { materialId, assignmentId }, Array.from(list));
      if (err) setError(err);
      await refresh();
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Remove this file?")) return;
    const res = await fetch(`/api/files/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Could not remove the file");
      return;
    }
    await refresh();
  }

  return (
    <div className="space-y-2">
      {files === null ? (
        <div className="text-xs text-muted">Loading files…</div>
      ) : files.length === 0 ? (
        emptyText ? <div className="text-xs text-muted">{emptyText}</div> : null
      ) : (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs"
            >
              <a
                href={`/api/files/${f.id}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-2 font-medium text-ink hover:text-brand"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-muted" />
                <span className="truncate">{f.fileName}</span>
                <span className="shrink-0 text-muted">{formatBytes(f.sizeBytes)}</span>
              </a>
              <span className="flex shrink-0 items-center gap-1">
                <a
                  href={`/api/files/${f.id}?download=1`}
                  className="rounded p-1 text-muted hover:bg-tile hover:text-ink"
                  aria-label={`Download ${f.fileName}`}
                  title="Download"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => remove(f.id)}
                    className="rounded p-1 text-muted hover:bg-tile hover:text-red-500"
                    aria-label={`Remove ${f.fileName}`}
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {canUpload && (
        <div>
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => upload(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-brand hover:text-brand disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
            {busy ? "Uploading…" : "Attach files"}
          </button>
          <span className="ml-2 text-[11px] text-muted">PDF, Office, text, images, ZIP or code · up to 25 MB</span>
        </div>
      )}

      {error && <div className="text-xs text-red-500">{error}</div>}
    </div>
  );
}

/** Uploads files one by one. Returns an error message, or null when all of them were saved. */
export async function uploadFilesTo(
  courseId: string,
  purpose: "material" | "assignment" | "submission",
  target: { materialId?: string; assignmentId?: string },
  files: File[],
): Promise<string | null> {
  for (const file of files) {
    const form = new FormData();
    form.set("file", file);
    form.set("purpose", purpose);
    if (target.materialId) form.set("materialId", target.materialId);
    if (target.assignmentId) form.set("assignmentId", target.assignmentId);
    const res = await fetch(`/api/courses/${courseId}/files`, { method: "POST", body: form });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      return `${file.name} could not be uploaded (${d.error ?? "error"})`;
    }
  }
  return null;
}

/** File chooser for create forms: files are uploaded after the item is created. */
export function FilePicker({
  files,
  onChange,
  label,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  label: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-line px-3 py-2 text-xs font-medium text-ink hover:border-brand hover:text-brand">
        <Paperclip className="h-3.5 w-3.5" />
        {label}
        <input
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            onChange([...files, ...Array.from(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </label>
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 text-xs text-ink">
              <span className="truncate">
                {f.name} <span className="text-muted">{formatBytes(f.size)}</span>
              </span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="rounded p-0.5 text-muted hover:text-red-500"
                aria-label={`Remove ${f.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
