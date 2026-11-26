// Small helpers for reading meeting roles and state from LiveKit participants.
// Roles and waiting status are set by OUR server (token attributes / moderation API),
// so clients can trust them. Hand raises are set by each participant for themselves.
import { Track, type Participant } from "livekit-client";

export const isHost = (p: Participant) => p.attributes?.role === "host";
export const isWaiting = (p: Participant) => p.attributes?.status === "waiting";
export const handRaisedAt = (p: Participant) => Number(p.attributes?.hand || 0);
export const displayName = (p: Participant) => p.name || p.identity;

export const hasCamera = (p: Participant) => {
  const pub = p.getTrackPublication(Track.Source.Camera);
  return !!pub && !pub.isMuted;
};
export const hasMic = (p: Participant) => {
  const pub = p.getTrackPublication(Track.Source.Microphone);
  return !!pub && !pub.isMuted;
};
export const isPresenting = (p: Participant) => !!p.getTrackPublication(Track.Source.ScreenShare);

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** A stable soft colour per person for avatar circles. */
const AVATAR_COLORS = ["#2563eb", "#0d9488", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#9333ea"];
export function avatarColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}
