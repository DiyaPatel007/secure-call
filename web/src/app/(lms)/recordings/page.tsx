import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { RecordingsList } from "@/components/recordings/RecordingsList";

export const instant = false;

export default async function RecordingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/recordings");

  return (
    <AppShell user={user}>
      <div className="space-y-5">
        <div>
          <h1 className="erp-title text-2xl font-bold text-ink">Recordings</h1>
          <p className="mt-1 text-sm text-muted">
            Recordings of your courses&apos; live classes and of meetings you recorded.
          </p>
        </div>
        <RecordingsList />
      </div>
    </AppShell>
  );
}
