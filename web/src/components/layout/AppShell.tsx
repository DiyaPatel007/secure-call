import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, Calendar, LayoutDashboard, Shield, Video } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { UserMenu } from "./UserMenu";
import { NotificationBell } from "./NotificationBell";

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
  // Signed in with a one-time password: choose your own before using anything.
  if (user.mustChangePassword) redirect("/change-password");
  const isAdmin = user.role === "super_admin" || user.role === "admin";

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <span className="rounded-lg bg-white/95 px-1.5 py-1 shadow-sm">
                <Image
                  src="/dau.png"
                  alt={shortName}
                  width={1115}
                  height={855}
                  unoptimized
                  className="h-6 w-auto"
                />
              </span>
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
                <span>Classroom</span>
              </Link>
              <Link
                href="/calendar"
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
              >
                <Calendar className="h-4 w-4" />
                <span>Calendar</span>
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
                  href="/admin/courses"
                  className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
                >
                  <Shield className="h-4 w-4" />
                  <span>Admin Console</span>
                </Link>
              )}
              {!isAdmin && user.role === "faculty" && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-ink">
                  <BookOpen className="h-3 w-3" />
                  Faculty
                </span>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <UserMenu user={user} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
