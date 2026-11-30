"use client";

// Teacher's controls for a running course live class.
//
// End-to-end encryption means the server must never see the meeting key. So the key is created
// in the teacher's browser, kept only there (rememberHostedMeeting), and the student invite link
// is shared OUTSIDE the LMS: posting it in the stream would store the key in the database.

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, Copy, ShieldAlert } from "lucide-react";
import { meetingLink, readHostedMeetingRaw, type MeetingSecrets } from "@/crypto/keys";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function LiveClassLinks({ room, compact = false }: { room: string; compact?: boolean }) {
  const raw = useSyncExternalStore(subscribe, () => readHostedMeetingRaw(room), () => null);
  const [copied, setCopied] = useState<"student" | "host" | null>(null);

  let secrets: MeetingSecrets | null = null;
  try {
    secrets = raw ? (JSON.parse(raw) as MeetingSecrets) : null;
  } catch {}

  const btn = compact
    ? "w-full rounded-xl px-3 py-1.5 text-xs font-medium"
    : "rounded-xl px-3 py-2 text-xs font-medium";

  if (!secrets?.secret) {
    // Started on another device or browser: this one doesn't have the key.
    return (
      <div className={compact ? "space-y-2" : "flex flex-wrap items-center gap-2"}>
        <p className="text-xs text-muted">
          The meeting key is only in the browser that started this class. Open the host link you copied there.
        </p>
        <Link href={`/m/${room}`} className={`${btn} block bg-brand text-center font-semibold text-on-brand hover:opacity-90`}>
          Open room {room}
        </Link>
      </div>
    );
  }

  const studentUrl = meetingLink(room, secrets.secret);
  const hostUrl = meetingLink(room, secrets.secret, secrets.hostKey);
  const copy = (text: string, which: "student" | "host") => {
    void navigator.clipboard.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="space-y-2">
      <div className={compact ? "space-y-2" : "flex flex-wrap items-center gap-2"}>
        <a href={hostUrl} className={`${btn} block bg-brand text-center font-semibold text-on-brand hover:opacity-90`}>
          Enter as host
        </a>
        <button type="button" onClick={() => copy(studentUrl, "student")} className={`${btn} inline-flex items-center justify-center gap-1.5 border border-line text-ink hover:border-brand`}>
          {copied === "student" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied === "student" ? "Copied" : "Copy student link"}
        </button>
        <button type="button" onClick={() => copy(hostUrl, "host")} className={`${btn} inline-flex items-center justify-center gap-1.5 border border-line text-muted hover:border-brand hover:text-ink`}>
          {copied === "host" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied === "host" ? "Copied" : "Copy host link (other device)"}
        </button>
      </div>
      <p className="flex gap-1.5 text-[11px] leading-snug text-muted">
        <ShieldAlert className="mt-px h-3.5 w-3.5 shrink-0 text-brand" />
        <span>
          Send the student link through your class WhatsApp group or college email, not in this LMS. The link
          contains the meeting key, and anything posted here is stored on the server.
        </span>
      </p>
    </div>
  );
}
