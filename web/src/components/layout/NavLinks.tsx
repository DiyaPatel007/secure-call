"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; exact?: boolean };

// ERP-style menu: the current page is a solid coral-red block on the charcoal bar ("main"),
// or an underlined tab on a white strip ("tabs", used for admin sections).
export function NavLinks({ items, variant = "main" }: { items: NavItem[]; variant?: "main" | "tabs" }) {
  const pathname = usePathname();
  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  if (variant === "tabs") {
    return (
      <nav className="thin-scroll flex gap-1 overflow-x-auto border-b border-line">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive(item) ? "page" : undefined}
            className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              isActive(item) ? "border-brand text-brand-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav className="thin-scroll flex overflow-x-auto">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item) ? "page" : undefined}
          className={`shrink-0 px-5 py-3 text-[15px] font-medium transition-colors ${
            isActive(item) ? "bg-brand text-on-brand" : "text-nav-ink/90 hover:bg-white/10 hover:text-nav-ink"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
