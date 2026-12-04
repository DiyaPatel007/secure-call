"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function CourseNavTabs({
  courseId,
  canManage,
  isLive,
}: {
  courseId: string;
  canManage: boolean;
  isLive: boolean;
}) {
  const pathname = usePathname();

  const tabs = [
    { href: `/courses/${courseId}`, label: "Stream", exact: true },
    { href: `/courses/${courseId}/classwork`, label: "Classwork", exact: false },
    { href: `/courses/${courseId}/quizzes`, label: "Quizzes", exact: false },
    { href: `/courses/${courseId}/people`, label: "People", exact: false },
    {
      href: `/courses/${courseId}/grades`,
      label: canManage ? "Grades" : "My Grades",
      exact: false,
    },
    {
      href: `/courses/${courseId}/attendance`,
      label: isLive ? "Live & Attendance ●" : "Live & Attendance",
      exact: false,
    },
    { href: `/courses/${courseId}/recordings`, label: "Recordings", exact: false },
    { href: `/courses/${courseId}/progress`, label: canManage ? "Class progress" : "My progress", exact: false },
    ...(canManage ? [{ href: `/courses/${courseId}/analytics`, label: "Analytics", exact: false }] : []),
  ];

  return (
    <nav className="flex flex-wrap items-center gap-1.5 border-b border-line pb-2">
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "bg-brand text-on-brand shadow-sm"
                : "text-muted hover:bg-tile hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
