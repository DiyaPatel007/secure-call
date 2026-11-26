"use client";

// Evidence for the validation plan:
//  - Security: bytes before/after the worker, i.e. what the SFU receives (opaque ciphertext).
//  - Performance: time spent per frame in crypto, and main-thread long tasks.
//  - Network: bitrate per track, to compare against participant count.
// "Export log" saves one sample per second as JSON for the report.

import { useEffect, useRef, useState } from "react";
import type { Participant } from "livekit-client";
import type { E2EEMode, StreamStats } from "@/crypto/protocol";
import type { MainThreadStats } from "@/hooks/useMainThreadMonitor";

interface Props {
  open: boolean;
  room: string;
  mode: E2EEMode;
  participants: Participant[];
  cryptoStats: StreamStats[];
  mainThread: MainThreadStats;
}

interface TrackRate {
  participant: string;
  kind: string;
  direction: "out" | "in";
  kbps: number;
}

function readBitrates(participants: Participant[]): TrackRate[] {
  const rates: TrackRate[] = [];
  for (const p of participants) {
    for (const pub of p.trackPublications.values()) {
      const track = pub.track as { currentBitrate?: number } | undefined;
      if (track?.currentBitrate === undefined) continue;
      rates.push({
        participant: p.identity,
        kind: pub.kind,
        direction: p.isLocal ? "out" : "in",
        kbps: Math.round(track.currentBitrate / 1000),
      });
    }
  }
  return rates;
}

export function Diagnostics({ open, room, mode, participants, cryptoStats, mainThread }: Props) {
  const [rates, setRates] = useState<TrackRate[]>([]);
  const log = useRef<object[]>([]);
  const latest = useRef({ participants, cryptoStats, mainThread });

  useEffect(() => {
    latest.current = { participants, cryptoStats, mainThread };
  });

  // Sample once per second for the whole call, even while the panel is closed.
  useEffect(() => {
    const timer = setInterval(() => {
      const { participants: ps, cryptoStats: cs, mainThread: mt } = latest.current;
      const r = readBitrates(ps);
      setRates(r);
      log.current.push({
        t: new Date().toISOString(),
        room,
        mode,
        participantCount: ps.length,
        bitratesKbps: r,
        crypto: cs,
        mainThread: mt,
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [room, mode]);

  function exportLog() {
    const blob = new Blob([JSON.stringify(log.current, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `secure-call-${mode}-${room}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (!open) return null;

  const totalOut = rates.filter((r) => r.direction === "out").reduce((s, r) => s + r.kbps, 0);
  const totalIn = rates.filter((r) => r.direction === "in").reduce((s, r) => s + r.kbps, 0);

  return (
    <section className="thin-scroll h-full space-y-3 overflow-y-auto p-4 text-xs" id="diagnostics">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <strong className="text-sm">Diagnostics</strong>
        <span>mode: {mode}</span>
        <span>participants: {participants.length}</span>
        <span>upload: {totalOut} kbps</span>
        <span>download: {totalIn} kbps</span>
        <span>
          main-thread long tasks: {mainThread.supported ? `${mainThread.longTasks} (${Math.round(mainThread.longTaskMs)} ms total, worst ${Math.round(mainThread.worstMs)} ms)` : "not supported"}
        </span>
        <button onClick={exportLog} className="ml-auto rounded-md border border-line px-2 py-1">
          Export log (JSON)
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono">
          <thead className="text-muted">
            <tr>
              <th className="pr-3">stream</th>
              <th className="pr-3">op</th>
              <th className="pr-3">cipher</th>
              <th className="pr-3">frames</th>
              <th className="pr-3">dropped</th>
              <th className="pr-3">avg µs/frame</th>
              <th className="pr-3">max ms</th>
              <th className="pr-3">bytes in (first 24)</th>
              <th>bytes out (first 24)</th>
            </tr>
          </thead>
          <tbody>
            {cryptoStats.map((s) => (
              <tr key={s.streamId} className="align-top">
                <td className="pr-3">
                  {s.participantId}/{s.kind}
                </td>
                <td className="pr-3">{s.operation}</td>
                <td className="pr-3">{s.cipher}</td>
                <td className="pr-3">{s.frames}</td>
                <td className={`pr-3 ${s.failures ? "text-red-600" : ""}`} title={s.lastError}>
                  {s.failures}
                </td>
                <td className="pr-3">{s.frames ? Math.round((s.cryptoMs / s.frames) * 1000) : "-"}</td>
                <td className="pr-3">{s.maxCryptoMs.toFixed(2)}</td>
                <td className="pr-3 break-all">{s.sampleIn ?? ""}</td>
                <td className="break-all">{s.sampleOut ?? ""}</td>
              </tr>
            ))}
            {cryptoStats.length === 0 && (
              <tr>
                <td colSpan={9} className="text-muted">
                  {mode === "off" ? "No worker in this mode (plain WebRTC)." : "Waiting for frames…"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-muted">
        For an encrypting sender, “bytes out” is exactly what LiveKit receives: after the first 10 (key frame) or
        3 bytes of clear VP8 header, it is ciphertext. For a receiver, “bytes in” is what LiveKit forwarded.
      </p>
    </section>
  );
}
