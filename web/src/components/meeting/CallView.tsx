"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Track, type Participant } from "livekit-client";
import { ChevronLeft, ChevronRight, Lock, Volume2, WifiOff, X } from "lucide-react";
import type { useMeeting } from "@/hooks/useMeeting";
import { useMainThreadMonitor } from "@/hooks/useMainThreadMonitor";
import { displayName, handRaisedAt, hasCamera, isHost, isPresenting, isWaiting } from "@/lib/participants";
import { Tile } from "./Tile";
import { ControlBar, type PanelName } from "./ControlBar";
import { PeoplePanel } from "./PeoplePanel";
import { ChatPanel } from "./ChatPanel";
import { InfoPanel } from "./InfoPanel";
import { Diagnostics } from "@/components/Diagnostics";

type Meeting = ReturnType<typeof useMeeting>;

interface Props {
  cls: Meeting;
  roomCode: string;
  inviteLink: string;
  hostLink?: string;
  testPattern: boolean;
}

/** How many tiles fit, by screen width (like Meet's "auto" layout). */
function useTilesPerPage(): number {
  const [n, setN] = useState(9);
  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      setN(w >= 1400 ? 16 : w >= 1024 ? 12 : w >= 640 ? 6 : 4);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return n;
}

function gridClass(n: number): string {
  if (n <= 1) return "grid-cols-1";
  if (n <= 2) return "grid-cols-1 sm:grid-cols-2";
  if (n <= 4) return "grid-cols-2";
  if (n <= 6) return "grid-cols-2 lg:grid-cols-3";
  if (n <= 9) return "grid-cols-3";
  if (n <= 12) return "grid-cols-3 xl:grid-cols-4";
  return "grid-cols-4";
}

export function CallView({ cls, roomCode, inviteLink, hostLink, testPattern }: Props) {
  const room = cls.room!;
  const [panel, setPanel] = useState<PanelName>(null);
  const [page, setPage] = useState(0);
  const [clock, setClock] = useState("");
  const perPage = useTilesPerPage();
  const mainThread = useMainThreadMonitor(true);
  const v = cls.version;

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);

  const { setChatOpen } = cls;
  useEffect(() => setChatOpen(panel === "chat"), [panel, setChatOpen]);

  // ---- who is in the meeting (recomputed on every batched update) ----
  const { people, waiting, presenter } = useMemo(() => {
    void v;
    const all: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
    return {
      people: all.filter((p) => !isWaiting(p)),
      waiting: all.filter((p) => isWaiting(p)),
      presenter: all.find((p) => isPresenting(p)),
    };
  }, [room, v]);

  // Order: host, you, current speakers, raised hands, cameras on, everyone else.
  const ordered = useMemo(() => {
    const speaking = new Set(cls.speakers);
    const score = (p: Participant) =>
      (isHost(p) ? 1000 : 0) + (p.isLocal ? 500 : 0) + (speaking.has(p.identity) ? 100 : 0) + (handRaisedAt(p) ? 50 : 0) + (hasCamera(p) ? 10 : 0);
    return [...people].sort((a, b) => score(b) - score(a) || displayName(a).localeCompare(displayName(b)));
  }, [people, cls.speakers]);

  const stripSize = presenter ? Math.min(6, Math.max(2, Math.floor(perPage / 2))) : perPage;
  const pages = Math.max(1, Math.ceil(ordered.length / stripSize));
  const currentPage = Math.min(page, pages - 1);
  const shown = ordered.slice(currentPage * stripSize, currentPage * stripSize + stripSize);

  // Only subscribe to the cameras we actually show: this is what makes 300+ people workable.
  const { setVisible } = cls;
  const shownIds = shown.filter((p) => !p.isLocal).map((p) => p.identity).join(",");
  useEffect(() => setVisible(shownIds ? shownIds.split(",") : []), [shownIds, setVisible]);

  const lp = room.localParticipant;
  const speaking = new Set(cls.speakers);
  const encrypted = cls.mode === "aes-gcm" || cls.mode === "xchacha20";

  const tile = (p: Participant, compact = false) => (
    <Tile
      key={p.identity}
      participant={p}
      version={v}
      speaking={speaking.has(p.identity)}
      mirror={p.isLocal && !testPattern}
      failing={!p.isLocal && cls.decryptState[p.identity] === "failing"}
      compact={compact}
    />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* top bar */}
      <header className="flex items-center gap-3 px-4 pt-3 text-sm">
        <span className="shrink-0 rounded-lg bg-white/95 px-2 py-1 shadow-sm">
          <Image
            src="/dau.png"
            alt="DAU"
            width={1115}
            height={855}
            unoptimized
            className="h-6 w-auto"
          />
        </span>
        <span className="truncate font-medium">{cls.title}</span>
        <span className="hidden text-muted sm:inline">{clock}</span>
        <span className="hidden font-mono text-muted md:inline">{roomCode}</span>
        <button
          onClick={() => setPanel("info")}
          className={`ml-auto flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${encrypted ? "border-emerald-800/50 light:border-emerald-300 bg-emerald-950/60 light:bg-emerald-50 text-emerald-300 light:text-emerald-700" : "border-amber-800/50 light:border-amber-300 bg-amber-950/60 light:bg-amber-50 text-amber-300 light:text-amber-700"}`}
          title="Encryption details"
        >
          <Lock size={13} /> {encrypted ? "End-to-end encrypted" : cls.mode === "eavesdropper" ? "Eavesdropper demo (no key)" : `Not encrypted (${cls.mode})`}
        </button>
      </header>

      {/* banners */}
      <div className="space-y-2 px-4 pt-2 empty:hidden">
        {cls.status === "reconnecting" && (
          <Banner tone="amber">
            <WifiOff size={16} /> Connection lost. Reconnecting…
          </Banner>
        )}
        {cls.audioBlocked && (
          <Banner tone="blue">
            <Volume2 size={16} /> Your browser blocked sound.
            <button onClick={cls.startAudio} className="ml-2 rounded-full bg-brand px-3 py-0.5 text-white">
              Allow sound
            </button>
          </Banner>
        )}
        {cls.error && (
          <Banner tone="red">
            {cls.error}
            <button onClick={cls.clearError} aria-label="Dismiss" className="ml-auto">
              <X size={16} />
            </button>
          </Banner>
        )}
        {cls.isHostUser && waiting.length > 0 && panel !== "people" && (
          <Banner tone="blue">
            {waiting.length === 1 ? `${displayName(waiting[0])} wants to join.` : `${waiting.length} people want to join.`}
            <button onClick={() => setPanel("people")} className="ml-2 rounded-full bg-brand px-3 py-0.5 text-white">
              View
            </button>
          </Banner>
        )}
      </div>

      {/* stage + side panel */}
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <main className="flex min-w-0 flex-1 flex-col gap-3">
          {presenter ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 lg:flex-row">
              <div className="min-h-0 min-w-0 flex-1">
                <Tile participant={presenter} version={v} source={Track.Source.ScreenShare} />
              </div>
              <div className="grid shrink-0 grid-cols-3 gap-3 lg:w-44 lg:grid-cols-1 lg:content-start xl:w-60">
                {shown.map((p) => (
                  <div key={p.identity} className="aspect-video">
                    {tile(p, true)}
                  </div>
                ))}
              </div>
            </div>
          ) : shown.length <= 2 ? (
            // Few people: keep 16:9 tiles centred instead of stretching (no cropping).
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 sm:flex-row">
              {shown.map((p) => (
                <div key={p.identity} className="aspect-video max-h-full w-full max-w-5xl">
                  {tile(p)}
                </div>
              ))}
            </div>
          ) : (
            <div className={`grid min-h-0 flex-1 auto-rows-fr gap-3 ${gridClass(shown.length)}`}>{shown.map((p) => tile(p, shown.length > 6))}</div>
          )}

          {pages > 1 && (
            <div className="flex items-center justify-center gap-2 text-sm text-muted">
              <button onClick={() => setPage(Math.max(0, currentPage - 1))} disabled={currentPage === 0} aria-label="Previous page" className="rounded-full p-1 hover:bg-tile disabled:opacity-30">
                <ChevronLeft size={18} />
              </button>
              Page {currentPage + 1} of {pages}
              <button onClick={() => setPage(Math.min(pages - 1, currentPage + 1))} disabled={currentPage >= pages - 1} aria-label="Next page" className="rounded-full p-1 hover:bg-tile disabled:opacity-30">
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </main>

        {panel && (
          <aside className="fixed inset-0 z-20 flex flex-col bg-surface sm:static sm:w-[360px] sm:shrink-0 sm:rounded-2xl sm:shadow-sm">
            <div className="flex items-center justify-between px-4 pt-4">
              <h2 className="text-lg font-medium">
                {panel === "people" ? "People" : panel === "chat" ? "In-call messages" : panel === "info" ? "Meeting details" : "Diagnostics"}
              </h2>
              <button onClick={() => setPanel(null)} aria-label="Close panel" className="rounded-full p-2 text-muted hover:bg-tile">
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              {panel === "people" && (
                <PeoplePanel
                  people={people}
                  waiting={waiting}
                  amHost={cls.isHostUser}
                  waitingRoomOn={cls.waitingRoomOn}
                  everyoneCanShare={cls.everyoneCanShare}
                  onModerate={cls.moderate}
                />
              )}
              {panel === "chat" && <ChatPanel messages={cls.messages} canSend onSend={cls.sendChat} />}
              {panel === "info" && (
                <InfoPanel
                  room={roomCode}
                  title={cls.title}
                  kind={cls.kind}
                  inviteLink={inviteLink}
                  hostLink={hostLink}
                  safetyCode={cls.safetyCode}
                  mode={cls.mode}
                />
              )}
              <Diagnostics
                open={panel === "diagnostics"}
                room={roomCode}
                mode={cls.mode}
                participants={people}
                cryptoStats={cls.cryptoStats}
                mainThread={mainThread}
              />
            </div>
          </aside>
        )}
      </div>

      <ControlBar
        micOn={lp.isMicrophoneEnabled}
        camOn={lp.isCameraEnabled}
        sharing={!!lp.getTrackPublication(Track.Source.ScreenShare)}
        handUp={handRaisedAt(lp) > 0}
        canShare={cls.isHostUser || cls.everyoneCanShare}
        isHost={cls.isHostUser}
        panel={panel}
        peopleCount={people.length}
        waitingCount={waiting.length}
        unread={cls.unread}
        onMic={cls.toggleMic}
        onCam={cls.toggleCam}
        onShare={cls.toggleScreen}
        onHand={cls.toggleHand}
        onPanel={setPanel}
        onLeave={cls.leave}
        onEnd={() => cls.moderate("end")}
      />
    </div>
  );
}

function Banner({ tone, children }: { tone: "amber" | "blue" | "red"; children: React.ReactNode }) {
  const cls = {
    amber: "border border-amber-800/50 light:border-amber-300 bg-amber-950/60 light:bg-amber-50 text-amber-200 light:text-amber-900",
    blue: "border border-amber-800/50 light:border-amber-300 bg-brand-soft text-amber-200 light:text-amber-900",
    red: "border border-red-800/50 light:border-red-300 bg-red-950/60 light:bg-red-50 text-red-200 light:text-red-800",
  }[tone];
  return <div className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${cls}`}>{children}</div>;
}
