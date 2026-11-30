import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { ThemeToggle } from "@/components/theme/ThemeProvider";

async function Content() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/change-password");
  return <ChangePasswordForm forced={user.mustChangePassword} />;
}

export default function ChangePasswordPage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-lg">
        <h1 className="mb-1 text-xl font-semibold text-ink">Change password</h1>
        <p className="mb-6 text-sm text-muted">Your password protects your courses, grades and submissions.</p>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-tile" />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}
