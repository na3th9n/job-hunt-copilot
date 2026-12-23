"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Shown at the top of every page until the user has a profile (hidden on /welcome itself). */
export function SetupBannerView() {
  const path = usePathname();
  if (path.startsWith("/welcome")) return null;
  return (
    <div className="mb-5 flex items-center justify-between gap-3 rounded-md border border-border bg-accent/40 px-4 py-2 text-sm" data-testid="setup-banner">
      <span>Finish setting up: add your profile basics, create a search and connect your AI.</span>
      <Link href="/welcome" className="font-medium underline">
        Finish setting up →
      </Link>
    </div>
  );
}
