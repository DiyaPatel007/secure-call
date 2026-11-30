"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, KeyRound, LogOut, Shield, User as UserIcon } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { ThemeToggle } from "@/components/theme/ThemeProvider";

export function UserMenu({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const isAdmin = user.role === "super_admin" || user.role === "admin";

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-xl border border-line bg-tile px-3 py-1.5 text-sm text-ink transition-colors hover:border-brand"
      >
        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand">
          {user.fullName.charAt(0).toUpperCase()}
        </div>
        <span className="hidden font-medium sm:inline">{user.fullName}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-line bg-surface p-3 shadow-xl">
            <div className="border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <UserIcon className="h-4 w-4 text-muted" />
                <span className="text-sm font-semibold text-ink">{user.fullName}</span>
              </div>
              <div className="mt-0.5 text-xs text-muted">{user.email}</div>
              <div className="mt-1.5 inline-flex items-center gap-1.5">
                <span className="rounded bg-brand-soft px-2 py-0.5 text-[11px] font-medium uppercase text-brand-ink">
                  {user.role}
                </span>
                {user.studentRollNo && (
                  <span className="font-mono text-[11px] text-muted">{user.studentRollNo}</span>
                )}
              </div>
            </div>

            <div className="border-b border-line py-3">
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
                Appearance
              </div>
              <ThemeToggle />
            </div>

            <div className="pt-2 space-y-1">
              {isAdmin && (
                <Link
                  href="/admin/courses"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink hover:bg-tile"
                >
                  <Shield className="h-4 w-4 text-brand" />
                  <span>Admin Console</span>
                </Link>
              )}
              <Link
                href="/change-password"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink hover:bg-tile"
              >
                <KeyRound className="h-4 w-4 text-brand" />
                <span>Change password</span>
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-red-500 hover:bg-tile"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
