"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppHref, useIsDemo } from "@/components/app-env";

const LINKS = [
  { href: "/today", label: "Today" },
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
  const href = useAppHref();
  const demo = useIsDemo();
  const links = demo ? [{ href: "", label: "How it works" }, ...LINKS] : LINKS;
  return (
    <nav className="flex flex-col gap-1 text-sm">
      {links.map((l) => {
        const active = l.href ? path.startsWith(href(l.href)) : path === href("");
        return (
          <Link
            key={l.href}
            href={href(l.href)}
            className={`rounded px-2 py-1 ${active ? "bg-accent font-medium" : "hover:bg-accent/60"}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
