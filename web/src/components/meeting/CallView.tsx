"use client";

import { useEffect, useMemo, useState } from "react";
import { Logo } from "@/components/Logo";
import { Track, type Participant } from "livekit-client";
import { ChevronLeft, ChevronRight, Lock, Volume2, WifiOff, X } from "lucide-react";
import type { useMeeting } from "@/hooks/useMeeting";
import type { useRecorder } from "@/hooks/useRecorder";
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
  recorder: ReturnType<typeof useRecorder>;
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

export function CallView({ cls, recorder, roomCode, inviteLink, hostLink, testPattern }: Props) {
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
        <Logo className="h-7 w-auto shrink-0" />
        <span className="h-6 w-px shrink-0 bg-line" />
        <span className="truncate font-medium">{cls.title}</span>
        <span className="hidden text-muted sm:inline">{clock}</span>
        <span className="hidden font-mono text-muted md:inline">{roomCode}</span>
        {cls.recordingOn && (
          <span
            className="ml-auto flex shrink-0 items-center gap-1.5 rounded-sm bg-brand px-2.5 py-1 text-xs font-semibold text-on-brand"
            title="This meeting is being recorded"
          >
            <span className="size-1.5 rounded-full bg-white" />
            Recording{recorder.phase === "recording" ? ` ${formatElapsed(recorder.elapsed)}` : ""}
          </span>
        )}
        <button
          onClick={() => setPanel("info")}
          className={`${cls.recordingOn ? "" : "ml-auto "}flex shrink-0 items-center gap-1.5 text-xs font-medium hover:underline ${encrypted ? "text-muted" : "text-brand-ink"}`}
          title="Encryption details"
        >
          <Lock size={13} /> {encrypted ? "Encrypted" : cls.mode === "eavesdropper" ? "No key (demo)" : "Not encrypted"}
        </button>
      </header>

      {/* banners */}
      <div className="space-y-2 px-4 pt-2 empty:hidden">
        {cls.recordingOn && !cls.isHostUser && (
          <Banner tone="red">This meeting is being recorded.</Banner>
        )}
        {recorder.error && (
          <Banner tone="amber">
            {recorder.error}
            <button onClick={recorder.clearError} className="ml-auto text-xs font-medium hover:underline">Dismiss</button>
          </Banner>
        )}
        {recorder.phase === "recording" && recorder.pending > 2 && (
          <Banner tone="amber">Recording upload is delayed. Check your connection and keep this tab open.</Banner>
        )}
        {cls.status === "reconnecting" && (
          <Banner tone="amber">
            <WifiOff size={16} /> Connection lost. Reconnecting…
          </Banner>
        )}
        {cls.audioBlocked && (
          <Banner tone="blue">
            <Volume2 size={16} /> Sound is off in this browser.
            <button onClick={cls.startAudio} className="ml-auto rounded-sm bg-brand px-3 py-1 text-xs font-semibold text-on-brand">
              Turn on sound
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
            <button onClick={() => setPanel("people")} className="ml-auto rounded-sm bg-brand px-3 py-1 text-xs font-semibold text-on-brand">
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
        recording={recorder.phase !== "idle"}
        onRecord={() => {
          if (recorder.phase === "recording") void recorder.stop();
          else if (
            recorder.phase === "idle" &&
            window.confirm("Start recording? Everyone in the meeting will see that it is being recorded. Keep this tab open while recording.")
          )
            void recorder.start();
        }}
      />
    </div>
  );
}

function formatElapsed(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function Banner({ tone, children }: { tone: "amber" | "blue" | "red"; children: React.ReactNode }) {
  const bar = { amber: "border-l-amber-500", blue: "border-l-accent", red: "border-l-brand" }[tone];
  return (
    <div role="status" className={`flex items-center gap-2 rounded-sm border border-line border-l-4 ${bar} bg-surface px-4 py-2 text-sm text-ink shadow-sm`}>
      {children}
    </div>
  );
}
