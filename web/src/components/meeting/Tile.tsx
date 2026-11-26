"use client";

import { memo, useEffect, useRef } from "react";
import { Track, type Participant } from "livekit-client";
import { Hand, MicOff, ShieldAlert } from "lucide-react";
import { avatarColor, displayName, handRaisedAt, hasMic, initials, isHost } from "@/lib/participants";

interface Props {
  participant: Participant;
  version: number; // re-attach when tracks change
  source?: Track.Source.Camera | Track.Source.ScreenShare;
  speaking?: boolean;
  mirror?: boolean;
  failing?: boolean; // can't decrypt this person's video (different key)
  compact?: boolean;
}

function TileInner({ participant, version, source = Track.Source.Camera, speaking, mirror, failing, compact }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const pub = participant.getTrackPublication(source);
  const track = pub && !pub.isMuted ? pub.track : undefined;
  const isScreen = source === Track.Source.ScreenShare;
  const name = displayName(participant);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !track) return;
    track.attach(el);
    return () => void track.detach(el);
  }, [track, version]);

  return (
    <div
      data-identity={participant.identity}
      data-source={isScreen ? "screen" : "camera"}
      className={`relative h-full w-full overflow-hidden rounded-2xl ${isScreen ? "bg-slate-900" : "bg-tile"} ${speaking && !isScreen ? "speaking" : ""}`}
    >
      {track ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full ${isScreen ? "object-contain" : "object-cover"} ${mirror ? "-scale-x-100" : ""}`}
        />
      ) : (
        <div className="grid h-full w-full place-items-center">
          <span
            className={`grid place-items-center rounded-full font-semibold text-white ${compact ? "size-12 text-lg" : "size-20 text-2xl"}`}
            style={{ background: avatarColor(participant.identity) }}
          >
            {initials(name)}
          </span>
        </div>
      )}

      {!isScreen && handRaisedAt(participant) > 0 && (
        <span className="absolute left-2 top-2 grid size-8 place-items-center rounded-full bg-amber-400 text-white shadow" title="Hand raised">
          <Hand size={16} />
        </span>
      )}
      {failing && (
        <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-red-600 px-2 py-1 text-xs text-white" title="Can't decrypt: this person may have a different meeting key">
          <ShieldAlert size={14} /> Can&apos;t decrypt
        </span>
      )}

      <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-lg bg-black/45 px-2 py-1 text-xs text-white">
        {!isScreen && !hasMic(participant) && <MicOff size={13} className="shrink-0" />}
        <span className="truncate">
          {isScreen ? `${name} is presenting` : name}
          {participant.isLocal && !isScreen ? " (You)" : ""}
        </span>
        {isHost(participant) && !isScreen && <span className="rounded bg-white/25 px-1 text-[10px] uppercase">Host</span>}
      </div>
    </div>
  );
}

export const Tile = memo(TileInner);
