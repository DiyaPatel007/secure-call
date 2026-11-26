"use client";

import { useState } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";

interface Props {
  room: string;
  title: string;
  kind: "lecture" | "meeting";
  inviteLink: string;
  hostLink?: string;
  safetyCode: string | null;
  mode: string;
}

export function InfoPanel({ room, title, kind, inviteLink, hostLink, safetyCode, mode }: Props) {
  return (
    <div className="thin-scroll h-full space-y-6 overflow-y-auto p-4">
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="text-sm text-muted">
          {kind === "lecture" ? "Lecture" : "Meeting"} · <span className="font-mono">{room}</span>
        </p>
      </div>

      <Field label="Invite link" value={inviteLink} hint="Share through a channel you trust. The part after # is the meeting key." />
      {hostLink && <Field label="Your host link" value={hostLink} hint="Keep private: it allows managing the meeting." warn />}

      <div className="space-y-2 rounded-2xl bg-green-50 p-4">
        <p className="flex items-center gap-2 font-medium text-green-800">
          <ShieldCheck size={18} /> End-to-end encrypted
        </p>
        <p className="text-sm text-green-900">
          Safety code: <strong className="font-mono tracking-wide" data-testid="safety-code">{safetyCode ?? "…"}</strong>
        </p>
        <p className="text-xs text-green-900/80">
          Everyone with the right key sees the same code. Read it out at the start; anyone seeing a different code has a
          different key and can&apos;t see or hear the meeting.
        </p>
        <p className="text-xs text-green-900/60">Cipher: {mode === "xchacha20" ? "XChaCha20-Poly1305 (WebAssembly)" : mode === "aes-gcm" ? "AES-256-GCM" : mode}</p>
      </div>
    </div>
  );
}

function Field({ label, value, hint, warn }: { label: string; value: string; hint: string; warn?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }
  return (
    <div className="space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${warn ? "border-amber-300 bg-amber-50" : "border-line bg-canvas"}`}>
        <input readOnly value={value} onFocus={(e) => e.target.select()} aria-label={label} className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none" />
        <button onClick={copy} aria-label={`Copy ${label}`} className="rounded-lg p-1.5 text-muted hover:bg-white hover:text-ink">
          {copied ? <Check size={16} className="text-green-600" /> : <Copy size={16} />}
        </button>
      </div>
      <p className={`text-xs ${warn ? "text-amber-700" : "text-muted"}`}>{hint}</p>
    </div>
  );
}
