import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "@/components/auth/LoginForm";
import { ThemeToggle } from "@/components/theme/ThemeProvider";

// Only same-site paths like "/calendar". "//evil.com" and "/\evil.com" also start with "/",
// but browsers treat them as another website, which would turn login into a phishing link.
function safeNextPath(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/dashboard";
  }
  return next;
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const redirectTo = safeNextPath(params.next);

  if (user) {
    redirect(redirectTo);
  }

  return <LoginForm redirectTo={redirectTo} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  // Laid out like the college ERP login (login.dau.ac.in): campus photo, white card on the left,
  // large red "Login" title.
  return (
    <main className="campus-bg relative flex min-h-screen items-center px-4 py-12 sm:px-10 lg:px-20">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-sm rounded-sm border-[6px] border-white/40 bg-surface p-8 shadow-xl">
        <Logo className="mx-auto mb-5 h-12 w-auto" />
        <h1 className="mb-6 text-4xl font-semibold text-brand">Login</h1>

        <Suspense fallback={<div className="h-44 animate-pulse rounded-lg bg-tile" />}>
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
