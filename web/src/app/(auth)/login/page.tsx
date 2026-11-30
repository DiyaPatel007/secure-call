import { Suspense } from "react";
import Image from "next/image";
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
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-lg">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 rounded-xl bg-white/95 px-3 py-2 shadow-sm">
            <Image
              src="/dau.png"
              alt="Dhirubhai Ambani University (formerly DA-IICT)"
              width={1115}
              height={855}
              unoptimized
              className="h-12 w-auto"
            />
          </span>
          <h1 className="text-xl font-semibold text-ink">DAU LMS &amp; Secure Call</h1>
          <p className="mt-1 text-sm text-muted">
            Sign in with your institutional account to access courses and live classes.
          </p>
        </div>

        <Suspense fallback={<div className="h-44 animate-pulse rounded-lg bg-tile" />}>
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
