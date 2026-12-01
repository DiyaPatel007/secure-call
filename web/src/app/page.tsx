"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, GraduationCap, Keyboard, Users } from "lucide-react";
import { meetingLink, generateRoomSecret, rememberMeetingSecrets } from "@/crypto/keys";
import { ThemeToggle } from "@/components/theme/ThemeProvider";

type Kind = "lecture" | "meeting";

interface Created {
  room: string;
  title: string;
  kind: Kind;
  inviteLink: string;
  hostLink: string;
}

const KINDS: { value: Kind; label: string; hint: string; icon: typeof Users }[] = [
  {
    value: "meeting",
    label: "Meeting",
    hint: "Faculty meetings, Senate, committees, discussions. Everyone can talk and share their screen.",
    icon: Users,
  },
  {
    value: "lecture",
    label: "Lecture / class",
    hint: "One main speaker, many listeners. Waiting room on, only you can share your screen.",
    icon: GraduationCap,
  },
];

export default function Home() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Kind>("meeting");
  const [waitingRoom, setWaitingRoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [joinText, setJoinText] = useState("");
  // Who is signed in: undefined = still checking, null = signed out.
  const [account, setAccount] = useState<{ role: string } | null | undefined>(undefined);
  const canCreate = !!account && account.role !== "student";

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d: { user: { role: string } | null }) => alive && setAccount(d.user))
      .catch(() => alive && setAccount(null));
    return () => {
      alive = false;
    };
  }, []);

  function pickKind(k: Kind) {
    setKind(k);
    setWaitingRoom(k === "lecture"); // sensible default per type; can still be changed
  }

  async function createMeeting(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, kind, waitingRoom }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not create the meeting.");
      // The meeting key is generated HERE, in the host's browser. No server ever sees it.
      const secret = generateRoomSecret();
      rememberMeetingSecrets(data.room, { secret, hostKey: data.hostKey });
      setCreated({
        room: data.room,
        title: data.title,
        kind: data.kind,
        inviteLink: meetingLink(data.room, secret),
        hostLink: meetingLink(data.room, secret, data.hostKey),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function joinByLink(e: FormEvent) {
    e.preventDefault();
    const text = joinText.trim();
    try {
      const url = new URL(text);
      if (url.pathname.startsWith("/m/")) {
        window.location.href = url.pathname + url.hash; // keep #key, stay on this server
        return;
      }
    } catch {}
    const code = text.toLowerCase().replace(/[^a-z-]/g, "");
    if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code)) router.push(`/m/${code}`);
    else setError("Paste the full invite link, or a meeting code like abc-defg-hij.");
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Same charcoal bar as the LMS and the college ERP */}
      <header className="bg-nav text-nav-ink">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <Logo variant="white" className="h-10 w-auto" />
            <span className="hidden h-8 w-px bg-white/25 sm:block" />
            <span className="hidden text-sm font-medium text-nav-muted sm:block">Meetings</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Link href="/dashboard" className="rounded-sm px-3 py-1.5 text-sm font-medium text-nav-ink/90 hover:bg-white/10">
              Dashboard
            </Link>
            {account === null && (
              <Link href="/login?next=/" className="rounded-sm bg-brand px-3 py-1.5 text-sm font-semibold text-on-brand hover:opacity-90">
                Login
              </Link>
            )}
            <ThemeToggle onDark />
          </nav>
        </div>
      </header>
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6">

      <section className="grid flex-1 items-center gap-10 py-10 md:grid-cols-2">
        <div className="space-y-6">
          <h1 className="erp-title text-3xl font-bold text-ink">Online Meetings</h1>
          <p className="max-w-md text-muted">
            Join a meeting with the link you received, or log in to start one. Audio, video and chat are end-to-end
            encrypted.
          </p>

          {!created && (
            <form onSubmit={joinByLink} className="flex max-w-md gap-2">
              <label className="flex flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-brand">
                <Keyboard size={18} className="text-muted" />
                <input
                  value={joinText}
                  onChange={(e) => setJoinText(e.target.value)}
                  placeholder="Paste invite link or code"
                  className="min-w-0 flex-1 bg-transparent py-3 outline-none"
                  aria-label="Invite link or meeting code"
                />
              </label>
              <button
                type="submit"
                disabled={!joinText.trim()}
                className="rounded-xl px-4 font-medium text-amber-400 light:text-amber-700 hover:bg-brand-soft disabled:text-muted disabled:hover:bg-transparent"
              >
                Join
              </button>
            </form>
          )}
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6 shadow-sm">
          {!created && !canCreate ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold">Start a meeting</h2>
                <p className="text-sm text-muted">
                  {account === undefined
                    ? "Checking your account…"
                    : account === null
                      ? "Faculty and staff sign in with their college account to start a meeting. Anyone with an invite link can join without an account."
                      : "Only faculty and staff can start meetings. To join one, paste the invite link or code you were given."}
                </p>
              </div>
              {account === null && (
                <Link
                  href="/login?next=/"
                  className="block w-full rounded-xl bg-brand py-3 text-center font-medium text-white hover:bg-brand/90"
                >
                  Sign in to start a meeting
                </Link>
              )}
            </div>
          ) : !created ? (
            <form onSubmit={createMeeting} className="space-y-5">
              <div>
                <h2 className="text-xl font-semibold">Start a meeting</h2>
                <p className="text-sm text-muted">You&apos;ll be the host and get a link to share.</p>
              </div>

              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="sr-only">Type</legend>
                {KINDS.map((k) => (
                  <button
                    key={k.value}
                    type="button"
                    onClick={() => pickKind(k.value)}
                    aria-pressed={kind === k.value}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition ${
                      kind === k.value ? "border-brand bg-brand-soft text-amber-300 light:text-amber-700" : "border-line hover:bg-tile"
                    }`}
                  >
                    <k.icon size={18} /> {k.label}
                  </button>
                ))}
              </fieldset>
              <p className="-mt-2 text-xs text-muted">{KINDS.find((k) => k.value === kind)?.hint}</p>

              <label className="block space-y-1">
                <span className="text-sm font-medium">Name</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={kind === "lecture" ? "e.g. IT314 · Software Engineering" : "e.g. Faculty & Senate meeting"}
                  maxLength={80}
                  className="w-full rounded-xl border border-line px-3 py-2.5 outline-none focus:border-brand"
                />
              </label>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={waitingRoom}
                  onChange={(e) => setWaitingRoom(e.target.checked)}
                  className="mt-1 size-4 accent-brand"
                />
                <span>
                  <span className="block text-sm font-medium">Waiting room</span>
                  <span className="block text-sm text-muted">People wait until you let them in.</span>
                </span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-brand py-3 font-medium text-white hover:bg-brand/90 disabled:opacity-60"
              >
                {busy ? "Creating…" : "Create meeting"}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-semibold">{created.title}</h2>
                <p className="text-sm text-muted">
                  {created.kind === "lecture" ? "Lecture" : "Meeting"} · <span className="font-mono">{created.room}</span>
                </p>
              </div>
              <CopyField
                label="Invite link"
                hint="Share this with DAU students or faculty (email, Moodle/LMS, WhatsApp)."
                value={created.inviteLink}
              />
              <CopyField
                label="Your host link"
                hint="Keep this private. Anyone with it can manage the meeting."
                value={created.hostLink}
                warn
              />
              <button
                onClick={() => (window.location.href = created.hostLink)}
                className="w-full rounded-xl bg-brand py-3 font-medium text-white hover:bg-brand/90"
              >
                Enter meeting
              </button>
            </div>
          )}
          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </div>
      </section>

      <footer className="border-t border-line pt-4 text-center text-sm text-muted">
        © Dhirubhai Ambani University. All rights reserved.
      </footer>
    </main>
    </div>
  );
}

function CopyField({ label, hint, value, warn }: { label: string; hint: string; value: string; warn?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }
  return (
    <div className="space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${warn ? "border-amber-700/60 light:border-amber-300 bg-amber-950/40 light:bg-amber-50" : "border-line bg-canvas"}`}>
        <input
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none"
        />
        <button onClick={copy} className="rounded-lg p-1.5 text-muted hover:bg-tile hover:text-ink" aria-label={`Copy ${label}`}>
          {copied ? <Check size={16} className="text-emerald-400 light:text-emerald-600" /> : <Copy size={16} />}
        </button>
      </div>
      <p className={`text-xs ${warn ? "text-amber-300 light:text-amber-700" : "text-muted"}`}>{hint}</p>
    </div>
  );
}
