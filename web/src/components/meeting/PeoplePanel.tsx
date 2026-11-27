"use client";

import { useEffect, useMemo, useState } from "react";
import type { Participant } from "livekit-client";
import { Hand, MicOff, Search, UserMinus, VolumeX } from "lucide-react";
import { avatarColor, displayName, handRaisedAt, hasMic, initials, isHost } from "@/lib/participants";
import type { ModerationAction } from "@/hooks/useMeeting";

interface Props {
  people: Participant[]; // admitted, incl. you
  waiting: Participant[];
  amHost: boolean;
  waitingRoomOn: boolean;
  everyoneCanShare: boolean;
  onModerate: (action: ModerationAction, extra?: { identity?: string; enabled?: boolean }) => void;
}

export function PeoplePanel({ people, waiting, amHost, waitingRoomOn, everyoneCanShare, onModerate }: Props) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const match = (p: Participant) => !q || displayName(p).toLowerCase().includes(q);

  const hands = useMemo(
    () => people.filter((p) => handRaisedAt(p) > 0).sort((a, b) => handRaisedAt(a) - handRaisedAt(b)),
    [people],
  );
  const sorted = useMemo(
    () =>
      [...people].sort(
        (a, b) =>
          Number(isHost(b)) - Number(isHost(a)) ||
          Number(b.isLocal) - Number(a.isLocal) ||
          displayName(a).localeCompare(displayName(b)),
      ),
    [people],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 p-4">
        <label className="flex items-center gap-2 rounded-xl border border-line px-3 focus-within:border-brand">
          <Search size={16} className="text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for people" className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" />
        </label>
        {amHost && (
          <div className="flex flex-wrap gap-2">
            <SmallButton onClick={() => onModerate("muteAll")}>
              <VolumeX size={14} /> Mute all
            </SmallButton>
            {hands.length > 0 && (
              <SmallButton onClick={() => onModerate("lowerAllHands")}>
                <Hand size={14} /> Lower all hands
              </SmallButton>
            )}
            <label className="flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs">
              <input
                type="checkbox"
                checked={waitingRoomOn}
                onChange={(e) => onModerate("setWaitingRoom", { enabled: e.target.checked })}
                className="accent-brand"
              />
              Waiting room
            </label>
            <label className="flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs">
              <input
                type="checkbox"
                checked={everyoneCanShare}
                onChange={(e) => onModerate("setEveryoneCanShare", { enabled: e.target.checked })}
                className="accent-brand"
              />
              Everyone can share screen
            </label>
          </div>
        )}
      </div>

      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto px-2 pb-4">
        {amHost && waiting.length > 0 && (
          <Section title={`Waiting to join (${waiting.length})`} action={waiting.length > 1 ? { label: "Admit all", onClick: () => onModerate("admitAll") } : undefined}>
            {waiting.filter(match).map((p) => (
              <Row key={p.identity} p={p}>
                <button onClick={() => onModerate("deny", { identity: p.identity })} className="rounded-full px-3 py-1 text-xs text-muted hover:bg-stone-800">
                  Deny
                </button>
                <button onClick={() => onModerate("admit", { identity: p.identity })} className="rounded-full bg-brand px-3 py-1 text-xs font-medium text-white hover:bg-brand/90">
                  Admit
                </button>
              </Row>
            ))}
          </Section>
        )}

        {hands.length > 0 && (
          <Section title={`Raised hands (${hands.length})`}>
            {hands.filter(match).map((p, i) => (
              <Row key={p.identity} p={p} prefix={`${i + 1}.`}>
                {amHost && (
                  <button onClick={() => onModerate("lowerHand", { identity: p.identity })} className="rounded-full px-3 py-1 text-xs text-amber-300 hover:bg-brand-soft">
                    Lower
                  </button>
                )}
              </Row>
            ))}
          </Section>
        )}

        <Section title={`In the meeting (${people.length})`}>
          {sorted.filter(match).map((p) => (
            <Row key={p.identity} p={p}>
              {!hasMic(p) ? (
                <MicOff size={16} className="text-muted" />
              ) : amHost && !p.isLocal ? (
                <IconButton label={`Mute ${displayName(p)}`} onClick={() => onModerate("mute", { identity: p.identity })}>
                  <VolumeX size={16} />
                </IconButton>
              ) : null}
              {amHost && !p.isLocal && !isHost(p) && (
                <RemoveButton name={displayName(p)} onConfirm={() => onModerate("remove", { identity: p.identity })} />
              )}
            </Row>
          ))}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: { label: string; onClick: () => void }; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-center justify-between px-2 pb-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
        {action && (
          <button onClick={action.onClick} className="text-xs font-medium text-brand hover:underline">
            {action.label}
          </button>
        )}
      </div>
      <ul>{children}</ul>
    </section>
  );
}

function Row({ p, prefix, children }: { p: Participant; prefix?: string; children?: React.ReactNode }) {
  const name = displayName(p);
  return (
    <li className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-stone-800/70">
      {prefix && <span className="w-4 text-xs text-muted">{prefix}</span>}
      <span className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: avatarColor(p.identity) }}>
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">
          {name}
          {p.isLocal && <span className="text-muted"> (You)</span>}
        </span>
        {isHost(p) && <span className="block text-xs text-muted">Host</span>}
      </span>
      <span className="flex items-center gap-1">{children}</span>
    </li>
  );
}

function SmallButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs hover:bg-stone-800/70">
      {children}
    </button>
  );
}

/** Two-step remove: first click asks, second click (within 4 s) removes. */
function RemoveButton({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(t);
  }, [asking]);
  if (asking) {
    return (
      <button onClick={onConfirm} className="rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700">
        Remove?
      </button>
    );
  }
  return (
    <IconButton label={`Remove ${name}`} onClick={() => setAsking(true)}>
      <UserMinus size={16} />
    </IconButton>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="grid size-8 place-items-center rounded-full text-muted hover:bg-stone-800 hover:text-ink">
      {children}
    </button>
  );
}
