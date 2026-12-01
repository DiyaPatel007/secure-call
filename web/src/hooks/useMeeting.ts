"use client";

// The meeting engine: owns the LiveKit Room and the E2EE pipeline, and exposes simple
// state + actions to the UI. Built for large meetings and lectures (300+ people):
//  - participants join with the mic OFF (and, in lectures, the camera OFF);
//  - we only subscribe to the videos currently on screen (autoSubscribe: false);
//  - re-renders are batched to at most one per animation frame.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DisconnectReason,
  ParticipantEvent,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type LocalTrack,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from "livekit-client";
import { E2EEManager } from "@/crypto/E2EEManager";
import type { E2EEMode, StreamStats } from "@/crypto/protocol";
import { deriveChatKey, deriveRoomKey, safetyCode } from "@/crypto/keys";
import { openChat, sealChat } from "@/crypto/chat";
import { createTestPatternTrack } from "@/lib/testPattern";
import { displayName, isWaiting } from "@/lib/participants";

export type MeetingStatus = "idle" | "connecting" | "waiting" | "connected" | "reconnecting" | "ended" | "error";
export type DecryptState = "ok" | "failing" | "waiting";

export interface ChatMessage {
  id: string;
  from: string; // identity
  name: string;
  text: string;
  ts: number;
  mine: boolean;
}

export interface JoinSettings {
  name: string;
  secret: string;
  hostKey?: string;
  camera: boolean;
  microphone: boolean;
  /** Synthetic video instead of devices (demos / automated tests). */
  testPattern?: boolean;
  mode?: E2EEMode;
}

export type ModerationAction =
  | "admit"
  | "admitAll"
  | "deny"
  | "remove"
  | "mute"
  | "muteAll"
  | "lowerHand"
  | "lowerAllHands"
  | "setWaitingRoom"
  | "setEveryoneCanShare"
  | "end";

export type MeetingKind = "lecture" | "meeting";

interface TrackAddedEmitter {
  on(event: "mediaTrackAdded", fn: (track: MediaStreamTrack, stream: MediaStream, receiver: RTCRtpReceiver) => void): void;
}

const ENDED_MESSAGES: Partial<Record<DisconnectReason, string>> = {
  [DisconnectReason.ROOM_DELETED]: "The host ended the meeting.",
  [DisconnectReason.PARTICIPANT_REMOVED]: "You were removed from the meeting.",
  [DisconnectReason.DUPLICATE_IDENTITY]: "You joined from another tab.",
  [DisconnectReason.SERVER_SHUTDOWN]: "The server restarted. Please rejoin.",
  [DisconnectReason.ROOM_CLOSED]: "The meeting has ended.",
};

export function useMeeting(roomCode: string) {
  const roomRef = useRef<Room | null>(null);
  const e2eeRef = useRef<E2EEManager | null>(null);
  const chatKeyRef = useRef<CryptoKey | null>(null);
  const settingsRef = useRef<JoinSettings | null>(null);
  const visibleRef = useRef<Set<string>>(new Set());
  const audioBoxRef = useRef<HTMLDivElement | null>(null);
  const prevStatsRef = useRef(new Map<string, StreamStats>());
  const startedRef = useRef(false);

  const [roomState, setRoomState] = useState<Room | null>(null); // for rendering
  const [status, setStatus] = useState<MeetingStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  // Why the call ended: decides whether the end screen offers Rejoin / Restart.
  const [endReason, setEndReason] = useState<"left" | "meeting-ended" | "removed">("left");
  const [version, setVersion] = useState(0);
  const [role, setRole] = useState<"host" | "participant">("participant");
  const [title, setTitle] = useState("Meeting");
  const [kind, setKind] = useState<MeetingKind>("meeting");
  const [waitingRoomOn, setWaitingRoomOn] = useState(true);
  const [everyoneCanShare, setEveryoneCanShare] = useState(false);
  // The host is recording: shown to everyone as a banner (set in the room metadata by the server).
  const [recordingOn, setRecordingOn] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const [speakers, setSpeakers] = useState<string[]>([]);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [cryptoStats, setCryptoStats] = useState<StreamStats[]>([]);
  const [decryptState, setDecryptState] = useState<Record<string, DecryptState>>({});
  const [mode, setMode] = useState<E2EEMode>("aes-gcm");
  const chatOpenRef = useRef(false);
  // True while this host's "End meeting for everyone" is in flight, so the host
  // sees "You ended the meeting" instead of "The host ended the meeting".
  const endedByMeRef = useRef(false);

  // ---- batched re-render: many events can arrive per frame in a big meeting ----
  const frameRef = useRef(0);
  const bump = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      setVersion((v) => v + 1);
    });
  }, []);

  /** Subscribe to: all audio, all screen shares, and only the cameras on screen. */
  const syncSubscriptions = useCallback(() => {
    const room = roomRef.current;
    if (!room || isWaiting(room.localParticipant)) return;
    for (const p of room.remoteParticipants.values()) {
      if (isWaiting(p)) continue;
      for (const pub of p.trackPublications.values()) {
        const want =
          pub.source === Track.Source.Camera ? visibleRef.current.has(p.identity) : true; // mic, screen, screen audio
        if (pub.isSubscribed !== want) pub.setSubscribed(want);
      }
    }
  }, []);

  const setVisible = useCallback(
    (identities: string[]) => {
      const next = new Set(identities);
      const prev = visibleRef.current;
      if (next.size === prev.size && [...next].every((i) => prev.has(i))) return;
      visibleRef.current = next;
      syncSubscriptions();
    },
    [syncSubscriptions],
  );

  const onStats = useCallback((raw: StreamStats[]) => {
    const room = roomRef.current;
    const bySid = new Map<string, string>();
    if (room) {
      bySid.set(room.localParticipant.sid, displayName(room.localParticipant));
      for (const p of room.remoteParticipants.values()) bySid.set(p.sid, p.identity);
    }
    const streams = raw.filter((s) => s.participantId !== "");
    const verdict: Record<string, DecryptState> = {};
    for (const s of streams) {
      if (s.operation !== "decrypt" || s.kind !== "video") continue;
      const id = bySid.get(s.participantId);
      if (!id) continue;
      const p = prevStatsRef.current.get(s.streamId);
      const newFrames = s.frames - (p?.frames ?? 0);
      const newFailures = s.failures - (p?.failures ?? 0);
      verdict[id] = newFrames > 0 ? "ok" : newFailures > 0 ? "failing" : (verdict[id] ?? "waiting");
    }
    prevStatsRef.current = new Map(streams.map((s) => [s.streamId, s]));
    setDecryptState(verdict);
    setCryptoStats(streams.map((s) => ({ ...s, participantId: bySid.get(s.participantId) ?? s.participantId })));
  }, []);

  const teardown = useCallback(() => {
    e2eeRef.current?.dispose();
    e2eeRef.current = null;
    roomRef.current = null;
    setRoomState(null);
    chatKeyRef.current = null;
    audioBoxRef.current?.remove();
    audioBoxRef.current = null;
    visibleRef.current = new Set();
    prevStatsRef.current.clear();
    startedRef.current = false;
  }, []);

  /** Turn on camera/mic after joining (or after being admitted from the waiting room). */
  const startMedia = useCallback(async () => {
    const room = roomRef.current;
    const s = settingsRef.current;
    if (!room || !s || startedRef.current) return;
    startedRef.current = true;
    const lp = room.localParticipant;
    const tasks: (() => Promise<unknown>)[] = [];
    if (s.camera) {
      tasks.push(() =>
        s.testPattern
          ? lp.publishTrack(createTestPatternTrack(s.name), { source: Track.Source.Camera })
          : lp.setCameraEnabled(true),
      );
    }
    if (s.microphone && !s.testPattern) tasks.push(() => lp.setMicrophoneEnabled(true));
    for (const t of tasks) {
      try {
        await t();
      } catch (e) {
        console.warn("Could not start a device:", e);
      }
    }
    syncSubscriptions();
    bump();
  }, [bump, syncSubscriptions]);

  const readMeta = useCallback((raw: string | undefined) => {
    try {
      const m = JSON.parse(raw || "{}");
      if (m.title) setTitle(String(m.title));
      setKind(m.kind === "lecture" ? "lecture" : "meeting");
      setWaitingRoomOn(m.waitingRoom !== false);
      setEveryoneCanShare(m.everyoneCanShare === true);
      setRecordingOn(m.recording === true);
    } catch {}
  }, []);

  const join = useCallback(
    async (s: JoinSettings) => {
      settingsRef.current = s;
      endedByMeRef.current = false;
      const e2eeMode = s.mode ?? "aes-gcm";
      setMode(e2eeMode);
      setStatus("connecting");
      setError(null);
      setMessages([]);
      try {
        // 1. Encryption first: no frame may leave before the key is in place.
        const e2ee = new E2EEManager(e2eeMode);
        e2eeRef.current = e2ee;
        e2ee.onStats(onStats);
        await e2ee.whenReady();
        const master = await deriveRoomKey(s.secret, roomCode);
        if (e2ee.encrypts) e2ee.setKey(master);
        chatKeyRef.current = await deriveChatKey(master);
        setCode(await safetyCode(master));

        // 2. Ask our server for a LiveKit token (the meeting key is NOT sent).
        const res = await fetch("/api/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: roomCode, name: s.name, hostKey: s.hostKey }),
        });
        const info = await res.json();
        if (!res.ok) throw new Error(info.error ?? `Server error ${res.status}`);
        setRole(info.role);
        setTitle(info.title);

        // 3. The room.
        const room = new Room({
          adaptiveStream: true, // small tiles get small video layers; hidden tiles get none
          dynacast: true, //       senders stop encoding layers nobody watches
          singlePeerConnection: false, // see docs/architecture.md §6 (transform timing)
          videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
          publishDefaults: { videoCodec: "vp8", red: false, simulcast: true },
        });
        roomRef.current = room;
        setRoomState(room);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __room?: Room }).__room = room;
        }

        // Attach E2EE transforms at the earliest possible moments (Chrome ignores late ones).
        room.localParticipant.on(ParticipantEvent.LocalSenderCreated, (sender, track) => {
          e2ee.attachSender(sender, {
            kind: track.kind === Track.Kind.Audio ? "audio" : "video",
            participantId: room.localParticipant.sid,
            streamId: track.mediaStreamTrack.id,
          });
        });
        room.installExtensions([
          {
            key: Symbol("secure-call-e2ee"),
            install: () => ({
              onEngineCreated(engine: unknown) {
                (engine as TrackAddedEmitter).on("mediaTrackAdded", (track, stream, receiver) => {
                  const [sid, trackSid] = stream.id.split("|");
                  e2ee.attachReceiver(receiver, {
                    kind: track.kind === "audio" ? "audio" : "video",
                    participantId: trackSid ? sid : "",
                    streamId: track.id,
                  });
                });
              },
            }),
          },
        ]);

        // Hidden container for everyone's audio (independent of which tiles are visible).
        const audioBox = document.createElement("div");
        audioBox.hidden = true;
        document.body.appendChild(audioBox);
        audioBoxRef.current = audioBox;

        room
          .on(RoomEvent.ParticipantConnected, () => {
            syncSubscriptions();
            bump();
          })
          .on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
            p.trackPublications.forEach((pub) => pub.track?.receiver && e2ee.label(pub.track.receiver, ""));
            bump();
          })
          .on(RoomEvent.TrackPublished, () => {
            syncSubscriptions();
            bump();
          })
          .on(RoomEvent.TrackUnpublished, bump)
          .on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, p: RemoteParticipant) => {
            if (track.receiver) e2ee.label(track.receiver, p.sid);
            if (track.kind === Track.Kind.Audio) audioBox.appendChild(track.attach());
            bump();
          })
          .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
            if (track.receiver) e2ee.label(track.receiver, "");
            if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove());
            bump();
          })
          .on(RoomEvent.TrackMuted, bump)
          .on(RoomEvent.TrackUnmuted, bump)
          .on(RoomEvent.LocalTrackPublished, bump)
          .on(RoomEvent.LocalTrackUnpublished, bump)
          .on(RoomEvent.ParticipantNameChanged, bump)
          .on(RoomEvent.ActiveSpeakersChanged, (ps: Participant[]) => setSpeakers(ps.map((p) => p.identity)))
          .on(RoomEvent.ParticipantAttributesChanged, (_changed, p: Participant) => {
            // Admitted from the waiting room?
            if (p.isLocal && !isWaiting(p) && roomRef.current?.state === "connected") {
              setStatus((st) => (st === "waiting" ? "connected" : st));
              void startMedia();
            }
            syncSubscriptions();
            bump();
          })
          .on(RoomEvent.RoomMetadataChanged, (m: string) => readMeta(m))
          .on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio))
          .on(RoomEvent.DataReceived, async (payload, participant, _kind, topic) => {
            if (topic !== "chat" || !participant || !chatKeyRef.current) return;
            const msg = await openChat(chatKeyRef.current, payload);
            if (!msg) return; // not decryptable: wrong key or tampered
            setMessages((m) =>
              [...m, { id: crypto.randomUUID(), from: participant.identity, name: displayName(participant), text: msg.text, ts: msg.ts, mine: false }].slice(-500),
            );
            if (!chatOpenRef.current) setUnread((u) => u + 1);
          })
          .on(RoomEvent.Reconnecting, () => setStatus("reconnecting"))
          .on(RoomEvent.Reconnected, () => {
            setStatus(isWaiting(room.localParticipant) ? "waiting" : "connected");
            syncSubscriptions();
            bump();
          })
          .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
            const msg =
              reason === DisconnectReason.ROOM_DELETED && endedByMeRef.current
                ? "You ended the meeting for everyone."
                : reason !== undefined
                  ? ENDED_MESSAGES[reason]
                  : undefined;
            teardown();
            setEndReason(
              reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.ROOM_CLOSED
                ? "meeting-ended"
                : reason === DisconnectReason.PARTICIPANT_REMOVED
                  ? "removed"
                  : "left",
            );
            setStatus("ended");
            setError(msg ?? "You left the meeting.");
          });

        await room.connect(info.url, info.token, { autoSubscribe: false });
        readMeta(room.metadata);
        setAudioBlocked(!room.canPlaybackAudio);

        if (info.waiting && isWaiting(room.localParticipant)) {
          setStatus("waiting");
        } else {
          setStatus("connected");
          await startMedia();
        }
        bump();
      } catch (e) {
        await roomRef.current?.disconnect();
        teardown();
        setStatus("error");
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [roomCode, onStats, bump, syncSubscriptions, startMedia, teardown, readMeta],
  );

  // ---------- actions ----------

  const leave = useCallback(() => void roomRef.current?.disconnect(), []);
  const getHostKey = useCallback(() => settingsRef.current?.hostKey, []);

  const toggleMic = useCallback(async () => {
    const lp = roomRef.current?.localParticipant;
    if (!lp) return;
    try {
      await lp.setMicrophoneEnabled(!lp.isMicrophoneEnabled);
    } catch {
      setError("Microphone is blocked. Allow it in the browser's address bar.");
    }
    bump();
  }, [bump]);

  const toggleCam = useCallback(async () => {
    const room = roomRef.current;
    const lp = room?.localParticipant;
    if (!lp) return;
    const pub = lp.getTrackPublication(Track.Source.Camera);
    try {
      if (settingsRef.current?.testPattern) {
        if (!pub) await lp.publishTrack(createTestPatternTrack(settingsRef.current.name), { source: Track.Source.Camera });
        else await (pub.isMuted ? pub.unmute() : pub.mute());
      } else {
        await lp.setCameraEnabled(!lp.isCameraEnabled);
      }
    } catch {
      setError("Camera is blocked. Allow it in the browser's address bar.");
    }
    bump();
  }, [bump]);

  const toggleScreen = useCallback(async () => {
    const lp = roomRef.current?.localParticipant;
    if (!lp) return;
    const pub = lp.getTrackPublication(Track.Source.ScreenShare);
    try {
      if (settingsRef.current?.testPattern) {
        if (pub?.track) {
          await lp.unpublishTrack(pub.track as LocalTrack, true);
        } else {
          await lp.publishTrack(createTestPatternTrack(`${settingsRef.current.name}'s screen`), {
            source: Track.Source.ScreenShare,
          });
        }
      } else {
        await lp.setScreenShareEnabled(!pub, { audio: true, selfBrowserSurface: "exclude" });
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === "NotAllowedError")) setError("Could not share the screen.");
    }
    bump();
  }, [bump]);

  const toggleHand = useCallback(async () => {
    const lp = roomRef.current?.localParticipant;
    if (!lp) return;
    await lp.setAttributes({ hand: lp.attributes?.hand ? "" : String(Date.now()) }).catch(() => {});
    bump();
  }, [bump]);

  const sendChat = useCallback(async (text: string) => {
    const room = roomRef.current;
    const key = chatKeyRef.current;
    const clean = text.trim().slice(0, 2000);
    if (!room || !key || !clean) return;
    const ts = Date.now();
    const sealed = await sealChat(key, { text: clean, ts });
    await room.localParticipant.publishData(sealed, { reliable: true, topic: "chat" });
    setMessages((m) =>
      [...m, { id: crypto.randomUUID(), from: room.localParticipant.identity, name: displayName(room.localParticipant), text: clean, ts, mine: true }].slice(-500),
    );
  }, []);

  const setChatOpen = useCallback((open: boolean) => {
    chatOpenRef.current = open;
    if (open) setUnread(0);
  }, []);

  const moderate = useCallback(
    async (action: ModerationAction, extra: { identity?: string; enabled?: boolean } = {}) => {
      // Set before the request: the server may close the room before the response arrives.
      if (action === "end") endedByMeRef.current = true;
      const res = await fetch("/api/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomCode, hostKey: settingsRef.current?.hostKey, action, ...extra }),
      }).catch(() => null);
      if (!res) {
        endedByMeRef.current = false;
        setError("Action failed: no connection to the server.");
        return;
      }
      if (!res.ok && action === "end") endedByMeRef.current = false;
      if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Action failed.");
    },
    [roomCode],
  );

  const startAudio = useCallback(async () => {
    await roomRef.current?.startAudio();
    setAudioBlocked(!roomRef.current?.canPlaybackAudio);
  }, []);

  useEffect(
    () => () => {
      void roomRef.current?.disconnect();
      e2eeRef.current?.dispose();
      audioBoxRef.current?.remove();
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  return {
    room: roomState,
    version,
    status,
    error,
    endReason,
    clearError: () => setError(null),
    role,
    isHostUser: role === "host",
    title,
    waitingRoomOn,
    kind,
    everyoneCanShare,
    safetyCode: code,
    mode,
    messages,
    unread,
    speakers,
    audioBlocked,
    cryptoStats,
    decryptState,
    join,
    leave,
    getHostKey,
    recordingOn,
    toggleMic,
    toggleCam,
    toggleScreen,
    toggleHand,
    sendChat,
    setChatOpen,
    setVisible,
    moderate,
    startAudio,
  };
}
