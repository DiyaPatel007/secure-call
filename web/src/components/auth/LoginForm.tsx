"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { PasswordInput } from "./PasswordInput";

export function LoginForm({
  redirectTo = "/dashboard",
}: {
  redirectTo?: string;
}) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Sign in failed");
        setLoading(false);
        return;
      }
      // A one-time password from the admin must be replaced first.
      router.push(data.user?.mustChangePassword ? "/change-password" : redirectTo);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  // Same layout as the college ERP login (login.dau.ac.in): plain fields, red LOGIN button.
  const field =
    "w-full rounded-sm border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none";
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p role="alert" className="text-sm font-semibold text-brand-ink">
          {error}
        </p>
      )}

      <label htmlFor="identifier" className="sr-only">Email or username</label>
      <input
        id="identifier"
        type="text"
        required
        autoComplete="username"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        placeholder="Email / Username"
        className={field}
      />

      <label htmlFor="password" className="sr-only">Password</label>
      <PasswordInput
        id="password"
        required
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
        className={field}
      />

      <div className="flex items-center justify-between gap-4 pt-1">
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 rounded-sm bg-brand px-5 py-2 text-sm font-semibold uppercase tracking-wide text-on-brand hover:opacity-90 disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Login
        </button>
        <span className="cursor-help text-sm text-ink" title="Passwords are reset by the admin office.">
          Forgot password?
        </span>
      </div>
    </form>
  );
}
