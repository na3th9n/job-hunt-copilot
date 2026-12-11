"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/leads", label: "Leads" },
  { href: "/applications", label: "Applications" },
  { href: "/outreach", label: "Outreach" },
  { href: "/runs", label: "Runs" },
  { href: "/import", label: "Import" },
  { href: "/settings", label: "Settings" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-px">
      {LINKS.map((l) => {
        const active = path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`border-l-2 px-2 py-1.5 ${
              active ? "border-highlight bg-accent text-foreground" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
