"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface Props {
  room: string;
  title: string;
  kind: "lecture" | "meeting";
  inviteLink: string;
  hostLink?: string;
  safetyCode: string | null;
  mode: string;
}

const CIPHERS: Record<string, string> = {
  "aes-gcm": "AES-256-GCM",
  xchacha20: "XChaCha20-Poly1305",
};

// Laid out like the information pop-up on the college ERP: red labels, plain values.
export function InfoPanel({ room, title, kind, inviteLink, hostLink, safetyCode, mode }: Props) {
  const encrypted = mode === "aes-gcm" || mode === "xchacha20";
  return (
    <div className="thin-scroll h-full space-y-6 overflow-y-auto p-4 text-sm">
      <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2">
        <Row label="Title" value={title} />
        <Row label="Type" value={kind === "lecture" ? "Lecture" : "Meeting"} />
        <Row label="Meeting code" value={<span className="font-mono">{room}</span>} />
      </dl>

      <section className="space-y-3 border-t border-line pt-4">
        <h3 className="font-semibold text-ink">Encryption</h3>
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2">
          <Row label="Status" value={encrypted ? "End-to-end encrypted" : "Not encrypted"} />
          <Row
            label="Safety code"
            value={
              <span className="font-semibold tabular-nums tracking-wide" data-testid="safety-code">
                {safetyCode ?? "…"}
              </span>
            }
          />
          {encrypted && <Row label="Cipher" value={CIPHERS[mode]} />}
        </dl>
        <p className="text-xs leading-relaxed text-muted">
          Everyone in this meeting should see the same safety code. Compare it with the host at the start.
        </p>
      </section>

      <section className="space-y-4 border-t border-line pt-4">
        <h3 className="font-semibold text-ink">Links</h3>
        <Field label="Invite link" value={inviteLink} hint="Share only with participants. It contains the meeting key." />
        {hostLink && <Field label="Host link" value={hostLink} hint="Do not share. It gives host controls." />}
      </section>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <dt className="text-brand-ink">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{value}</dd>
    </>
  );
}

function Field({ label, value, hint }: { label: string; value: string; hint: string }) {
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
      <span className="text-brand-ink">{label}</span>
      <div className="flex items-center gap-2 rounded-sm border border-line bg-surface px-2.5 py-1.5">
        <input
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-ink outline-none"
        />
        <button onClick={copy} aria-label={`Copy ${label}`} title="Copy" className="p-1 text-muted hover:text-ink">
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}
