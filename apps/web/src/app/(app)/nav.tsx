"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/leads", label: "Leads" },
  { href: "/applications", label: "Applications" },
  { href: "/outreach", label: "Outreach" },
  { href: "/runs", label: "Runs" },
  { href: "/settings", label: "Settings" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1 text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`rounded px-2 py-1 ${
            path.startsWith(l.href) ? "bg-neutral-100 font-medium dark:bg-neutral-800" : "hover:bg-neutral-50 dark:hover:bg-neutral-900"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
