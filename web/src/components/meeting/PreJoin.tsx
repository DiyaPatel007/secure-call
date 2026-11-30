"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { createLocalVideoTrack, type LocalVideoTrack } from "livekit-client";
import { KeyRound, Lock, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { createTestPatternTrack } from "@/lib/testPattern";
import { avatarColor, initials } from "@/lib/participants";
import { extractMeetingKey } from "@/crypto/keys";

export interface PreJoinResult {
  name: string;
  secret: string;
  camera: boolean;
  microphone: boolean;
}

interface Props {
  room: string;
  isHostLink: boolean;
  secret?: string;
  testPattern: boolean;
  busy: boolean;
  error: string | null;
  onJoin: (r: PreJoinResult) => void;
}

const NAME_KEY = "secure-call:name";

interface MeetingInfo {
  exists: boolean;
  title?: string;
  kind?: "lecture" | "meeting";
}

export function PreJoin({ room, isHostLink, secret: initialSecret, testPattern, busy, error, onJoin }: Props) {
  const [name, setName] = useState("");
  const [secret, setSecret] = useState(initialSecret ?? "");
  // The host starts with camera + mic on. Participants always start muted; their camera
  // starts on in meetings and off in lectures (calmer for 300 listeners).
  const [camera, setCamera] = useState(isHostLink);
  const [microphone, setMicrophone] = useState(isHostLink);
  const [info, setInfo] = useState<MeetingInfo | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touched = useRef(false); // once the user flips a switch, stop applying defaults

  useEffect(() => {
    let stored = "";
    try {
      stored = localStorage.getItem(NAME_KEY) ?? "";
    } catch {}
    const fromUrl = new URLSearchParams(window.location.search).get("name") ?? "";
    queueMicrotask(() => setName(fromUrl || stored));
  }, []);

  // Show the meeting's name and type before joining (public info, no secrets).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/meeting-info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room }),
    })
      .then((r) => r.json())
      .then((i: MeetingInfo) => {
        if (cancelled) return;
        setInfo(i);
        if (!isHostLink && !touched.current && i.kind === "meeting") setCamera(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [room, isHostLink]);

  // Live camera preview while the switch is on.
  useEffect(() => {
    if (!camera) return;
    let track: LocalVideoTrack | null = null;
    let cancelled = false;
    (async () => {
      try {
        const t = testPattern ? createTestPatternTrack("Camera preview") : await createLocalVideoTrack();
        if (cancelled) return t.stop();
        track = t;
        if (videoRef.current) t.attach(videoRef.current);
        setPreviewError(null);
      } catch {
        if (!cancelled) setPreviewError("Camera is blocked or not available.");
      }
    })();
    return () => {
      cancelled = true;
      track?.stop();
    };
  }, [camera, testPattern]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n || !secret) return;
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {}
    onJoin({ name: n, secret, camera, microphone });
  }

  const toggle = (on: boolean) =>
    `grid size-12 place-items-center rounded-full border transition ${on ? "border-white/30 bg-black/55 text-white backdrop-blur hover:bg-black/70" : "border-red-500 bg-red-500 text-white"}`;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6">
      <header className="mb-6 flex items-center gap-3">
        <span className="rounded-xl bg-white/95 px-2.5 py-1.5 shadow-sm">
          <Image
            src="/dau.png"
            alt="Dhirubhai Ambani University (formerly DA-IICT)"
            width={1115}
            height={855}
            unoptimized
            className="h-9 w-auto"
          />
        </span>
        <span className="pl-1 text-sm font-semibold text-ink">DAU Secure Call</span>
      </header>
      <div className="grid flex-1 items-center gap-8 md:grid-cols-[1.4fr_1fr]">
      <div className="relative aspect-video overflow-hidden rounded-3xl bg-stone-900">
        {camera && !previewError ? (
          <video ref={videoRef} autoPlay playsInline muted className={`h-full w-full object-cover ${testPattern ? "" : "-scale-x-100"}`} />
        ) : (
          <div className="grid h-full place-items-center text-center text-stone-300">
            <div className="space-y-3">
              <span
                className="mx-auto grid size-20 place-items-center rounded-full text-2xl font-semibold text-white"
                style={{ background: avatarColor(name || "x") }}
              >
                {initials(name || "?")}
              </span>
              <p>{previewError ?? "Camera is off"}</p>
            </div>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-4 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              touched.current = true;
              setMicrophone((v) => !v);
            }}
            className={toggle(microphone)}
            aria-label={microphone ? "Turn microphone off" : "Turn microphone on"}
          >
            {microphone ? <Mic size={20} /> : <MicOff size={20} />}
          </button>
          <button
            type="button"
            onClick={() => {
              touched.current = true;
              setCamera((v) => !v);
            }}
            className={toggle(camera)}
            aria-label={camera ? "Turn camera off" : "Turn camera on"}
          >
            {camera ? <Video size={20} /> : <VideoOff size={20} />}
          </button>
        </div>
      </div>

      <form onSubmit={submit} className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold">{isHostLink ? "Ready to start?" : "Ready to join?"}</h1>
          {info?.title && <p className="font-medium">{info.title}</p>}
          <p className="text-sm text-muted">
            {info?.kind === "lecture" ? "Lecture" : info?.kind === "meeting" ? "Meeting" : ""}
            {info?.kind ? " · " : ""}
            <span className="font-mono">{room}</span>
          </p>
          {info && !info.exists && !isHostLink && (
            <p className="mt-2 rounded-xl border border-amber-800/50 light:border-amber-300 bg-amber-950/50 light:bg-amber-50 px-3 py-2 text-sm text-amber-200 light:text-amber-900">
              This meeting hasn&apos;t started yet, or it has ended.
            </p>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-sm font-medium">Your name</span>
          <input
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            required
            autoFocus
            placeholder="Full name as others should see it"
            className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 outline-none focus:border-brand"
          />
        </label>

        {!initialSecret && (
          <label className="block space-y-1">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <KeyRound size={14} /> Meeting key or invite link
            </span>
            <input
              name="secret"
              type="password"
              value={secret}
              onChange={(e) => setSecret(extractMeetingKey(e.target.value))}
              required
              autoComplete="off"
              placeholder="Paste the invite link your host shared"
              className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 outline-none focus:border-brand"
            />
          </label>
        )}

        <button
          type="submit"
          disabled={busy || !name.trim() || !secret}
          className="w-full rounded-full bg-brand py-3 font-medium text-white hover:bg-brand/90 disabled:opacity-60"
        >
          {busy ? "Joining…" : isHostLink ? "Start meeting" : "Join now"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Lock size={12} /> End-to-end encrypted. The key never leaves your browser.
        </p>
      </form>
      </div>
    </main>
  );
}
