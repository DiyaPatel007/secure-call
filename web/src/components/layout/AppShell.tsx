import Link from "next/link";
import { BookOpen, LayoutDashboard, Shield, Video } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { UserMenu } from "./UserMenu";

export function AppShell({
  user,
  platformTitle = "DAU LMS",
  shortName = "DAU",
  children,
}: {
  user: SessionUser;
  platformTitle?: string;
  shortName?: string;
  children: React.ReactNode;
}) {
  const isAdmin = user.role === "super_admin" || user.role === "admin";

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-xs font-bold text-brand">
                {shortName}
              </div>
              <span className="text-base font-semibold tracking-tight text-ink">
                {platformTitle}
              </span>
            </Link>

            <nav className="hidden items-center gap-1 md:flex">
              <Link
                href="/dashboard"
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>Dashboard</span>
              </Link>
              <Link
                href="/dashboard"
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
              >
                <BookOpen className="h-4 w-4" />
                <span>Courses</span>
              </Link>
              <Link
                href="/"
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
              >
                <Video className="h-4 w-4" />
                <span>E2EE Meet</span>
              </Link>
              {isAdmin && (
                <Link
                  href="/admin/branding"
                  className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
                >
                  <Shield className="h-4 w-4" />
                  <span>Admin</span>
                </Link>
              )}
            </nav>
          </div>

          <UserMenu user={user} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
