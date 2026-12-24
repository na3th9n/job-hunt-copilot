"use client";
import { useAppHref } from "@/components/app-env";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/settings", label: "Profile" },
  { href: "/settings/searches", label: "Searches" },
  { href: "/settings/ai", label: "Connect your AI" },
  { href: "/settings/data", label: "Your data" },
];

export function SettingsTabs() {
  const href = useAppHref();
  const path = usePathname();
  return (
    <nav className="mb-6 flex gap-1 border-b border-border text-sm" data-testid="settings-tabs">
      {TABS.map((t) => {
        const active = t.href === "/settings" ? path === href("/settings") : path.startsWith(href(t.href));
        return (
          <Link
            key={t.href}
            href={href(t.href)}
            className={`-mb-px border-b-2 px-3 py-2 ${active ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
