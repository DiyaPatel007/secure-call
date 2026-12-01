import { redirect } from "next/navigation";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { NavLinks } from "@/components/layout/NavLinks";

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

  const navItems = [
    { href: "/admin/courses", label: "Courses" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/academics", label: "Academics" },
    { href: "/admin/branding", label: "Branding" },
    { href: "/admin/security", label: "Security" },
  ];

  // Same ERP-style frame as the rest of the LMS (it also enforces the password change);
  // the admin sections are tabs underneath.
  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <NavLinks items={navItems} variant="tabs" />
        {children}
      </div>
    </AppShell>
  );
}
