"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, LogOut } from "lucide-react";
import { useMeeting } from "@/hooks/useMeeting";
import { useRecorder } from "@/hooks/useRecorder";
import { meetingLink, readMeetingSecrets, type MeetingSecrets } from "@/crypto/keys";
import type { E2EEMode } from "@/crypto/protocol";
import { PreJoin, type PreJoinResult } from "./PreJoin";
import { CallView } from "./CallView";

const MODES: E2EEMode[] = ["aes-gcm", "xchacha20", "passthrough", "off", "eavesdropper"];

export function MeetingRoom({ roomCode }: { roomCode: string }) {
  const meeting = useMeeting(roomCode);
  const cls = meeting; // short alias used below
  const [secrets, setSecrets] = useState<MeetingSecrets | null>(null);
  const [testPattern, setTestPattern] = useState(false);
  const [mode, setMode] = useState<E2EEMode>("aes-gcm");
  const [last, setLast] = useState<PreJoinResult | null>(null);
  // Lives here, not in CallView, so leaving the meeting doesn't cut off the last uploads.
  const recorder = useRecorder({
    room: cls.room,
    roomCode,
    title: cls.title,
    getHostKey: cls.getHostKey,
    connected: cls.status === "connected" || cls.status === "reconnecting",
  });

  useEffect(() => {
    const s = readMeetingSecrets(roomCode);
    const q = new URLSearchParams(window.location.search);
    const m = q.get("mode") as E2EEMode | null;
    queueMicrotask(() => {
      setSecrets(s);
      setTestPattern(q.get("test") === "1");
      if (m && MODES.includes(m)) setMode(m);
    });
  }, [roomCode]);

  if (!secrets) return null; // reading the URL fragment (one frame)

  const join = (r: PreJoinResult) => {
    setLast(r);
    void cls.join({ ...r, hostKey: secrets.hostKey, testPattern, mode });
  };
  const secret = secrets.secret ?? last?.secret ?? "";
  const inviteLink = secret ? meetingLink(roomCode, secret) : "";
  const hostLink = cls.isHostUser && secrets.hostKey && secret ? meetingLink(roomCode, secret, secrets.hostKey) : undefined;

  if ((cls.status === "connected" || cls.status === "reconnecting") && cls.room) {
    return <CallView cls={cls} recorder={recorder} roomCode={roomCode} inviteLink={inviteLink} hostLink={hostLink} testPattern={testPattern} />;
  }

  if (cls.status === "waiting") {
    return (
      <Centered>
        <Loader2 size={32} className="animate-spin text-brand" />
        <h1 className="text-2xl font-semibold">Asking to join…</h1>
        <p className="text-muted">You&apos;ll join the meeting when the host lets you in.</p>
        <button onClick={cls.leave} className="rounded-sm border border-line px-5 py-2 text-sm hover:bg-surface">
          Cancel
        </button>
      </Centered>
    );
  }

  if (cls.status === "ended") {
    return (
      <Centered>
        <LogOut size={32} className="text-muted" />
        <h1 className="text-2xl font-semibold">{cls.error ?? "You left the meeting."}</h1>
        {recorder.phase === "stopping" && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 size={16} className="animate-spin" /> Saving the recording… please keep this page open.
          </p>
        )}
        <div className="flex gap-3">
          {/* After "end for everyone" only the host can start it again; a removed person stays out. */}
          {last && cls.endReason === "left" && (
            <button onClick={() => join(last)} className="rounded-sm border border-line px-5 py-2 text-sm hover:bg-surface">
              Rejoin
            </button>
          )}
          {last && cls.endReason === "meeting-ended" && cls.isHostUser && (
            <button onClick={() => join(last)} className="rounded-sm border border-line px-5 py-2 text-sm hover:bg-surface">
              Restart meeting
            </button>
          )}
          <Link href="/" className="rounded-sm bg-brand px-5 py-2 text-sm text-white hover:bg-brand/90">
            Return to home screen
          </Link>
        </div>
      </Centered>
    );
  }

  return (
    <PreJoin
      room={roomCode}
      isHostLink={!!secrets.hostKey}
      secret={secrets.secret}
      testPattern={testPattern}
      busy={cls.status === "connecting"}
      error={cls.status === "error" ? cls.error : null}
      onJoin={join}
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">{children}</main>;
}
