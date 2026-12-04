import { Logo } from "@/components/Logo";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { SessionUser } from "@/lib/auth/session";
import { UserMenu } from "./UserMenu";
import { NotificationBell } from "./NotificationBell";
import { NavLinks, type NavItem } from "./NavLinks";

// Page frame for every LMS page, styled like the college ERP: a charcoal bar with the logo,
// notifications and the user, then a charcoal menu row where the current page is coral-red.
export function AppShell({
  user,
  platformTitle = "DAU LMS",
  children,
}: {
  user: SessionUser;
  platformTitle?: string;
  /** Kept for callers; the official logo is used instead. */
  shortName?: string;
  children: React.ReactNode;
}) {
  // Signed in with a one-time password: choose your own before using anything.
  if (user.mustChangePassword) redirect("/change-password");
  const isAdmin = user.role === "super_admin" || user.role === "admin";

  const items: NavItem[] = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/calendar", label: "Calendar" },
    { href: "/notes", label: "Notes" },
    { href: "/recordings", label: "Recordings" },
    { href: "/", label: "Meetings", exact: true },
    ...(isAdmin ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 bg-nav text-nav-ink shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-3">
            <Logo variant="white" className="h-10 w-auto shrink-0" />
            <span className="hidden h-8 w-px bg-white/25 sm:block" />
            <span className="hidden truncate text-sm font-medium text-nav-muted sm:block">{platformTitle}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <NotificationBell />
            <UserMenu user={user} />
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto max-w-7xl sm:px-2">
            <NavLinks items={items} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
