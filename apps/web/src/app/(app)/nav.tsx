"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/today", label: "Today" },
  { href: "/play", label: "Play" },
  { href: "/leads", label: "Leads" },
  { href: "/applications", label: "Applications" },
  { href: "/inbox", label: "Inbox" },
  { href: "/outreach", label: "Outreach" },
  { href: "/companies", label: "Companies" },
  { href: "/runs", label: "Runs" },
  { href: "/import", label: "Import" },
  { href: "/settings", label: "Settings" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1 text-sm">
      {LINKS.map((l) => {
        const active = path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`rounded px-2 py-1 ${active ? "bg-accent font-medium" : "hover:bg-accent/60"}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
