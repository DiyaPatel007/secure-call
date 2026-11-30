import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { ThemeToggle } from "@/components/theme/ThemeProvider";

export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/admin/courses");
  }
  if (!isAdminRole(user.role)) {
    redirect("/dashboard");
  }
  if (user.mustChangePassword) {
    redirect("/change-password");
  }

  const navItems = [
    { href: "/admin/courses", label: "Courses" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/academics", label: "Academics" },
    { href: "/admin/branding", label: "Branding" },
    { href: "/admin/security", label: "Security" },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface px-6 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="text-sm font-semibold text-ink hover:text-brand">
              ← Back to Classroom
            </Link>
            <nav className="flex flex-wrap items-center gap-1.5">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-tile hover:text-ink"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted sm:inline">{user.fullName}</span>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
