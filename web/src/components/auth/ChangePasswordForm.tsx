"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { PasswordInput } from "./PasswordInput";

const MIN_LENGTH = 10; // keep in sync with MIN_PASSWORD_LENGTH in lib/auth/password.ts

export function ChangePasswordForm({ forced }: { forced: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next !== confirm) {
      setError("The two new passwords don't match.");
      return;
    }
    setBusy(true);
    const res = await fetch("/api/me/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    }).catch(() => null);
    setBusy(false);
    if (!res) {
      setError("Network error. Please try again.");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Could not change the password.");
      return;
    }
    setDone(true);
    setTimeout(() => {
      router.push("/dashboard");
      router.refresh();
    }, 1200);
  }

  if (done) {
    return (
      <p role="status" className="rounded-lg border border-line bg-tile px-3.5 py-3 text-sm text-ink">
        Password changed. Your other devices have been signed out. Opening your dashboard…
      </p>
    );
  }

  const field =
    "w-full rounded-lg border border-line bg-tile px-3 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-brand focus:outline-none";
  const label = "mb-1.5 block text-xs font-medium text-muted";

  return (
    <form onSubmit={submit} className="space-y-4">
      {forced && (
        <p className="rounded-lg border border-line bg-tile px-3.5 py-2.5 text-sm text-ink">
          You signed in with a one-time password. Choose your own password to continue.
        </p>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-500">
          {error}
        </div>
      )}
      <div>
        <label htmlFor="current" className={label}>
          {forced ? "One-time password" : "Current password"}
        </label>
        <PasswordInput id="current" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor="new" className={label}>New password</label>
        <PasswordInput id="new" required minLength={MIN_LENGTH} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={field} />
        <p className="mt-1 text-xs text-muted">At least {MIN_LENGTH} characters, not containing your name or username.</p>
      </div>
      <div>
        <label htmlFor="confirm" className={label}>Repeat new password</label>
        <PasswordInput id="confirm" required minLength={MIN_LENGTH} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        <span>{busy ? "Saving…" : "Change password"}</span>
      </button>
      {!forced && (
        <Link href="/dashboard" className="block text-center text-sm text-muted hover:text-ink">
          Cancel
        </Link>
      )}
    </form>
  );
}
