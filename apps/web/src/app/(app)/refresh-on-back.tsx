"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Next restores Back/Forward from its own cache without asking the server, so
 * a page could miss what you changed since. Ask again; filters and selection
 * stay. (Link clicks already fetch fresh data.)
 */
export function RefreshOnBack() {
  const router = useRouter();
  useEffect(() => {
    // Deferred so the refresh runs after Next has restored the page.
    const onPop = () => setTimeout(() => router.refresh(), 0);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [router]);
  return null;
}
