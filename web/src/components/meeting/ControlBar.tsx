"use client";

import { useState, type ReactNode } from "react";
import {
  Activity,
  Hand,
  Info,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from "lucide-react";

export type PanelName = "people" | "chat" | "info" | "diagnostics" | null;

interface Props {
  micOn: boolean;
  camOn: boolean;
  sharing: boolean;
  handUp: boolean;
  canShare: boolean;
  isHost: boolean;
  panel: PanelName;
  peopleCount: number;
  waitingCount: number;
  unread: number;
  onMic: () => void;
  onCam: () => void;
  onShare: () => void;
  onHand: () => void;
  onPanel: (p: PanelName) => void;
  onLeave: () => void;
  onEnd: () => void;
}

function RoundButton({
  label,
  active = true,
  danger,
  highlight,
  onClick,
  children,
  badge,
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  highlight?: boolean;
  onClick: () => void;
  children: ReactNode;
  badge?: number | string;
}) {
  const cls = danger
    ? "bg-red-500 text-white hover:bg-red-600"
    : highlight
      ? "bg-brand-soft text-amber-300 hover:bg-amber-900/40"
      : active
        ? "bg-stone-800 text-ink hover:bg-stone-700"
        : "bg-red-500 text-white hover:bg-red-600";
  return (
    <button onClick={onClick} aria-label={label} title={label} className={`relative grid size-12 shrink-0 place-items-center rounded-full transition ${cls}`}>
      {children}
      {badge !== undefined && badge !== 0 && (
        <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-brand px-1 text-[11px] font-semibold leading-5 text-white">{badge}</span>
      )}
    </button>
  );
}

export function ControlBar(p: Props) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const toggle = (name: PanelName) => p.onPanel(p.panel === name ? null : name);

  return (
    <div className="flex items-center justify-between gap-2 px-2 py-3 sm:px-4">
      <div className="hidden w-48 lg:block" />

      <div className="flex flex-1 items-center justify-center gap-2 overflow-x-auto sm:gap-3">
        <RoundButton label={p.micOn ? "Turn off microphone" : "Turn on microphone"} active={p.micOn} onClick={p.onMic}>
          {p.micOn ? <Mic size={20} /> : <MicOff size={20} />}
        </RoundButton>
        <RoundButton label={p.camOn ? "Turn off camera" : "Turn on camera"} active={p.camOn} onClick={p.onCam}>
          {p.camOn ? <Video size={20} /> : <VideoOff size={20} />}
        </RoundButton>
        {p.canShare && (
          <RoundButton label={p.sharing ? "Stop presenting" : "Present your screen"} highlight={p.sharing} onClick={p.onShare}>
            <MonitorUp size={20} />
          </RoundButton>
        )}
        <RoundButton label={p.handUp ? "Lower hand" : "Raise hand"} highlight={p.handUp} onClick={p.onHand}>
          <Hand size={20} />
        </RoundButton>

        <div className="relative">
          <button
            onClick={() => (p.isHost ? setConfirmLeave((v) => !v) : p.onLeave())}
            aria-label="Leave meeting"
            title="Leave meeting"
            className="grid h-12 w-16 place-items-center rounded-full bg-red-500 text-white hover:bg-red-600"
          >
            <PhoneOff size={20} />
          </button>
          {confirmLeave && (
            <div className="absolute bottom-14 left-1/2 w-56 -translate-x-1/2 space-y-1 rounded-2xl border border-line bg-surface p-2 shadow-lg">
              <button onClick={p.onLeave} className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-stone-800">
                Leave (meeting continues)
              </button>
              <button onClick={p.onEnd} className="w-full rounded-xl px-3 py-2 text-left text-sm text-red-400 hover:bg-red-950/50">
                End meeting for everyone
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:w-48 sm:justify-end">
        <PanelButton label="Meeting details" active={p.panel === "info"} onClick={() => toggle("info")}>
          <Info size={20} />
        </PanelButton>
        <PanelButton label="People" active={p.panel === "people"} onClick={() => toggle("people")} badge={p.isHost && p.waitingCount ? p.waitingCount : undefined} count={p.peopleCount}>
          <Users size={20} />
        </PanelButton>
        <PanelButton label="Chat" active={p.panel === "chat"} onClick={() => toggle("chat")} badge={p.unread || undefined}>
          <MessageSquare size={20} />
        </PanelButton>
        <PanelButton label="Diagnostics" active={p.panel === "diagnostics"} onClick={() => toggle("diagnostics")}>
          <Activity size={20} />
        </PanelButton>
      </div>
    </div>
  );
}

function PanelButton({
  label,
  active,
  onClick,
  children,
  badge,
  count,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  badge?: number;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`relative flex h-11 items-center gap-1 rounded-full px-2.5 transition ${active ? "bg-brand-soft text-amber-300" : "text-ink hover:bg-stone-800"}`}
    >
      {children}
      {count !== undefined && <span className="text-sm font-medium">{count}</span>}
      {badge !== undefined && (
        <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-amber-500 px-1 text-[11px] font-semibold leading-5 text-white">{badge}</span>
      )}
    </button>
  );
}
