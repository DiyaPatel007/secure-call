"use client";

// Records a meeting IN THE HOST'S BROWSER.
//
// The server only ever sees end-to-end encrypted media, so it cannot record. The host's browser
// already has every stream decrypted, so it:
//   1. draws the meeting onto a 1280x720 canvas (screen share + speaker, or a camera grid),
//   2. mixes everyone's audio with the Web Audio API,
//   3. encodes both with MediaRecorder (WebM: VP8 video + Opus audio),
//   4. uploads a piece every 10 seconds (PUT /api/recordings/:id/chunks/:n), retrying on errors,
//   5. on stop, asks the server to join the pieces into one file (POST .../finish).
// Uploading during the meeting means a crash loses at most the last few seconds.

import { useCallback, useEffect, useRef, useState } from "react";
import { Track, type Participant, type Room } from "livekit-client";

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 15;
const PIECE_MS = 10_000; //          one uploaded piece every 10 s
const MAX_SECONDS = 3 * 60 * 60; //  stop automatically after 3 hours

export type RecorderPhase = "idle" | "starting" | "recording" | "stopping";

type Piece = { index: number; blob: Blob };

type Session = {
  id: string;
  recorder: MediaRecorder;
  audio: AudioContext;
  ticker: Worker;
  videos: Map<string, HTMLVideoElement>;
  sounds: Map<string, MediaStreamAudioSourceNode>;
  queue: Piece[];
  uploading: boolean;
  nextIndex: number;
  startedAt: number;
  stopped: Promise<void>;
};

function pickMimeType(): string {
  const options = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"];
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? "video/webm";
}

// A timer in a Worker keeps ticking when the tab is in the background, unlike setInterval on
// the page (which browsers slow to once per second there).
function makeTicker(fps: number): Worker {
  const code = `setInterval(() => postMessage(0), ${Math.round(1000 / fps)});`;
  return new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
}

type VideoItem = { key: string; track: MediaStreamTrack; name: string; screen: boolean; speaking: boolean };

function collectVideo(room: Room): VideoItem[] {
  const items: VideoItem[] = [];
  const add = (p: Participant) => {
    for (const pub of p.trackPublications.values()) {
      const t = pub.track;
      if (!t || t.kind !== Track.Kind.Video || pub.isMuted || !t.mediaStreamTrack) continue;
      if (t.mediaStreamTrack.readyState !== "live") continue;
      items.push({
        key: `${p.identity}:${pub.trackSid}`,
        track: t.mediaStreamTrack,
        name: p.name || p.identity,
        screen: pub.source === Track.Source.ScreenShare,
        speaking: p.isSpeaking,
      });
    }
  };
  add(room.localParticipant);
  for (const p of room.remoteParticipants.values()) add(p);
  return items;
}

function collectAudio(room: Room): Array<{ key: string; track: MediaStreamTrack }> {
  const items: Array<{ key: string; track: MediaStreamTrack }> = [];
  const add = (p: Participant) => {
    for (const pub of p.trackPublications.values()) {
      const t = pub.track;
      if (!t || t.kind !== Track.Kind.Audio || !t.mediaStreamTrack) continue;
      if (t.mediaStreamTrack.readyState !== "live") continue;
      items.push({ key: `${p.identity}:${pub.trackSid}`, track: t.mediaStreamTrack });
    }
  };
  add(room.localParticipant);
  for (const p of room.remoteParticipants.values()) add(p);
  return items;
}

export function useRecorder(opts: {
  room: Room | null;
  roomCode: string;
  title: string;
  getHostKey: () => string | undefined;
  connected: boolean;
}) {
  const { room, roomCode, title, getHostKey, connected } = opts;
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState(0); // pieces waiting to upload
  const [error, setError] = useState<string | null>(null);
  const session = useRef<Session | null>(null);
  const titleRef = useRef(title);
  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  // ---- uploads: one at a time, in order, retried until they succeed ----
  const pump = useCallback(async (s: Session) => {
    if (s.uploading) return;
    s.uploading = true;
    try {
      let delay = 1000;
      while (s.queue.length > 0) {
        const piece = s.queue[0];
        const res = await fetch(`/api/recordings/${s.id}/chunks/${piece.index}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: piece.blob,
        }).catch(() => null);
        if (res?.ok) {
          s.queue.shift();
          setPending(s.queue.length);
          delay = 1000;
          continue;
        }
        if (res && (res.status === 409 || res.status === 413 || res.status === 404)) {
          // Recording ended on the server, or hit its size limit: retrying won't help.
          const data = await res.json().catch(() => ({}));
          setError(data.error ?? "Upload stopped.");
          s.queue.length = 0;
          setPending(0);
          if (s.recorder.state !== "inactive") s.recorder.stop();
          break;
        }
        await new Promise((r) => setTimeout(r, delay)); // network trouble: wait and retry
        delay = Math.min(delay * 2, 30_000);
      }
    } finally {
      s.uploading = false;
    }
  }, []);

  // ---- drawing one frame of the composed picture ----
  const drawFrame = useCallback((s: Session, ctx: CanvasRenderingContext2D, r: Room) => {
    const items = collectVideo(r);

    // Keep one hidden <video> per track to read frames from.
    for (const it of items) {
      if (!s.videos.has(it.key)) {
        const v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.srcObject = new MediaStream([it.track]);
        void v.play().catch(() => {});
        s.videos.set(it.key, v);
      }
    }
    for (const [key, v] of s.videos) {
      if (!items.some((it) => it.key === key)) {
        v.srcObject = null;
        s.videos.delete(key);
      }
    }

    ctx.fillStyle = "#1b1e22";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const drawVideo = (it: VideoItem, x: number, y: number, w: number, h: number, cover: boolean) => {
      const v = s.videos.get(it.key);
      if (!v || v.videoWidth === 0) return;
      const scale = cover ? Math.max(w / v.videoWidth, h / v.videoHeight) : Math.min(w / v.videoWidth, h / v.videoHeight);
      const dw = v.videoWidth * scale;
      const dh = v.videoHeight * scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      ctx.restore();
    };
    const label = (text: string, x: number, y: number) => {
      ctx.font = "600 16px Montserrat, system-ui, sans-serif";
      const w = ctx.measureText(text).width + 16;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x, y - 24, w, 24);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(text, x + 8, y - 7);
    };

    const screen = items.find((it) => it.screen);
    const cams = items.filter((it) => !it.screen);
    if (screen) {
      // Presentation fills the frame; the active speaker (or first camera) in the corner.
      drawVideo(screen, 0, 0, WIDTH, HEIGHT, false);
      const speaker = cams.find((c) => c.speaking) ?? cams[0];
      if (speaker) {
        const w = 288, h = 162, x = WIDTH - w - 16, y = HEIGHT - h - 16;
        ctx.fillStyle = "#000";
        ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
        drawVideo(speaker, x, y, w, h, true);
        label(speaker.name, x, y + h);
      }
    } else if (cams.length > 0) {
      const shown = cams.slice(0, 9);
      const cols = Math.ceil(Math.sqrt(shown.length));
      const rows = Math.ceil(shown.length / cols);
      const w = WIDTH / cols, h = HEIGHT / rows;
      shown.forEach((c, i) => {
        const x = (i % cols) * w, y = Math.floor(i / cols) * h;
        drawVideo(c, x + 4, y + 4, w - 8, h - 8, true);
        if (c.speaking) {
          ctx.strokeStyle = "#dc5050";
          ctx.lineWidth = 4;
          ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
        }
        label(c.name, x + 12, y + h - 12);
      });
    } else {
      // Nobody on video: show who is in the meeting.
      const people = [r.localParticipant, ...r.remoteParticipants.values()].slice(0, 12);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 28px Montserrat, system-ui, sans-serif";
      ctx.fillText(titleRef.current, 48, 80);
      ctx.font = "500 22px Montserrat, system-ui, sans-serif";
      people.forEach((p, i) => {
        ctx.fillStyle = p.isSpeaking ? "#dc5050" : "#c5cad0";
        ctx.fillText(`${p.isSpeaking ? "● " : ""}${p.name || p.identity}`, 48, 140 + i * 40);
      });
    }

    // Small title + date bar, like a lecture capture.
    const stamp = `${titleRef.current} · ${new Date().toLocaleString()}`;
    ctx.font = "500 14px Montserrat, system-ui, sans-serif";
    const tw = ctx.measureText(stamp).width + 20;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(12, 12, tw, 26);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(stamp, 22, 30);
  }, []);

  // ---- audio: (re)connect every microphone / screen-share audio track to the mix ----
  const syncAudio = useCallback((s: Session, dest: MediaStreamAudioDestinationNode, r: Room) => {
    const items = collectAudio(r);
    for (const it of items) {
      if (!s.sounds.has(it.key)) {
        const src = s.audio.createMediaStreamSource(new MediaStream([it.track]));
        src.connect(dest);
        s.sounds.set(it.key, src);
      }
    }
    for (const [key, src] of s.sounds) {
      if (!items.some((it) => it.key === key)) {
        src.disconnect();
        s.sounds.delete(key);
      }
    }
  }, []);

  const start = useCallback(async () => {
    if (!room || session.current) return;
    setError(null);
    setPhase("starting");

    // Browsers keep new audio paused unless it starts right after a user click, and MediaRecorder
    // produces NOTHING while its audio track is paused. So: create and resume the mixer now,
    // synchronously in the click, before waiting for the server.
    const audio = new AudioContext();
    void audio.resume();

    const res = await fetch("/api/recordings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room: roomCode, hostKey: getHostKey() }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      void audio.close();
      setError(data.error ?? "Could not start recording.");
      setPhase("idle");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d")!;
    const dest = audio.createMediaStreamDestination();
    // A silent tone keeps the audio track producing data even when nobody speaks.
    const silence = audio.createConstantSource();
    const mute = audio.createGain();
    mute.gain.value = 0;
    silence.connect(mute).connect(dest);
    silence.start();
    if (audio.state !== "running") {
      await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 1500))]);
    }
    if (audio.state !== "running") {
      // Still blocked (no recent click): resume on the next click anywhere.
      setError("Click anywhere on the page to start recording sound.");
      const unlock = () => void audio.resume().then(() => setError(null));
      document.addEventListener("pointerdown", unlock, { once: true });
    }
    const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const recorder = new MediaRecorder(stream, {
      mimeType: pickMimeType(),
      videoBitsPerSecond: 1_500_000,
      audioBitsPerSecond: 96_000,
    });

    let resolveStopped!: () => void;
    const s: Session = {
      id: data.id,
      recorder,
      audio,
      ticker: makeTicker(FPS),
      videos: new Map(),
      sounds: new Map(),
      queue: [],
      uploading: false,
      nextIndex: 0,
      startedAt: Date.now(),
      stopped: new Promise<void>((r) => (resolveStopped = r)),
    };
    session.current = s;

    let tick = 0;
    let lastData = Date.now();
    let warned = false;
    s.ticker.onmessage = () => {
      drawFrame(s, ctx, room);
      if (tick++ % FPS === 0) {
        syncAudio(s, dest, room); // once a second is enough to pick up new speakers
        const secs = Math.floor((Date.now() - s.startedAt) / 1000);
        setElapsed(secs);
        if (secs >= MAX_SECONDS && recorder.state === "recording") recorder.stop();
        // Watchdog: the browser recorder should hand over a piece every 10 s.
        if (!warned && recorder.state === "recording" && Date.now() - lastData > PIECE_MS * 2.5) {
          warned = true;
          setError("Recording has paused. Click on the page, or stop and start the recording again.");
        }
      }
    };
    recorder.ondataavailable = (e) => {
      if (e.data.size === 0) return;
      lastData = Date.now();
      if (warned) {
        warned = false;
        setError(null);
      }
      s.queue.push({ index: s.nextIndex++, blob: e.data });
      setPending(s.queue.length);
      void pump(s);
    };
    recorder.onstop = () => resolveStopped();

    drawFrame(s, ctx, room);
    syncAudio(s, dest, room);
    recorder.start(PIECE_MS);
    setElapsed(0);
    setPhase("recording");
  }, [room, roomCode, getHostKey, drawFrame, syncAudio, pump]);

  const stop = useCallback(async () => {
    const s = session.current;
    if (!s) return;
    setPhase("stopping");
    if (s.recorder.state !== "inactive") s.recorder.stop();
    await s.stopped; // the last piece has been handed over

    // Give the remaining uploads up to two minutes.
    const deadline = Date.now() + 120_000;
    while ((s.queue.length > 0 || s.uploading) && Date.now() < deadline) {
      void pump(s);
      await new Promise((r) => setTimeout(r, 500));
    }

    s.ticker.terminate();
    for (const v of s.videos.values()) v.srcObject = null;
    for (const src of s.sounds.values()) src.disconnect();
    void s.audio.close();

    await fetch(`/api/recordings/${s.id}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationSeconds: (Date.now() - s.startedAt) / 1000 }),
    }).catch(() => {});
    session.current = null;
    setPending(0);
    setPhase("idle");
  }, [pump]);

  // Leaving the meeting (or being disconnected) stops the recording cleanly.
  useEffect(() => {
    if (!connected && session.current) void stop();
  }, [connected, stop]);

  // Closing the tab: warn first; if closed anyway, tell the server to finish with what it has
  // (the server also finishes silent recordings by itself after 10 minutes).
  useEffect(() => {
    if (phase !== "recording") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const finish = () => {
      const s = session.current;
      if (!s) return;
      navigator.sendBeacon(
        `/api/recordings/${s.id}/finish`,
        new Blob([JSON.stringify({ durationSeconds: (Date.now() - s.startedAt) / 1000 })], { type: "application/json" }),
      );
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", finish);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", finish);
    };
  }, [phase]);

  return { phase, elapsed, pending, error, start, stop, clearError: () => setError(null) };
}
