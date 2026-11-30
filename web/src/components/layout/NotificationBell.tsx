"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";

type Notification = {
  id: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

const REFRESH_MS = 60_000; // check for new notifications once a minute

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { notifications: Notification[]; unread: number };
    setItems(data.notifications);
    setUnread(data.unread);
  }, []);

  useEffect(() => {
    // First load and periodic refresh both happen in callbacks, not in the effect body.
    const first = setTimeout(load, 0);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    // Opening the list marks everything as read (the dots stay until it is closed).
    if (next && unread > 0) {
      setUnread(0);
      void fetch("/api/notifications", { method: "PATCH" });
    }
    if (!next) void load();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `Notifications (${unread} unread)` : "Notifications"}
        title="Notifications"
        className="relative grid size-9 place-items-center rounded-xl border border-line bg-tile text-muted transition-colors hover:border-brand hover:text-ink"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-on-brand">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={toggle} />
          <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface shadow-xl">
            <p className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">Notifications</p>
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">No notifications yet.</p>
            ) : (
              <ul className="thin-scroll max-h-96 divide-y divide-line overflow-y-auto">
                {items.map((n) => {
                  const content = (
                    <>
                      <span className="flex items-start gap-2">
                        {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-ink">{n.title}</span>
                          {n.body && <span className="block text-xs text-muted">{n.body}</span>}
                          <span className="mt-0.5 block text-[11px] text-muted">{timeAgo(n.createdAt)}</span>
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={n.id}>
                      {n.href ? (
                        <Link href={n.href} onClick={toggle} className="block px-4 py-3 hover:bg-tile">
                          {content}
                        </Link>
                      ) : (
                        <div className="px-4 py-3">{content}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
