"use client";
/** The demo's frame: banner, the real sidebar, and the demo's actions and links. */
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { AppEnvProvider, type AppEnv } from "@/components/app-env";
import { useHydrated } from "@/lib/use-hydrated";
import { Nav } from "@/app/(app)/nav";
import { demoActions } from "./actions";
import { DEMO_USER } from "./seed";

const env: AppEnv = { actions: demoActions, base: "/demo", demo: true };

export function DemoShell({ children }: { children: React.ReactNode }) {
  // The demo lives only in the browser (its dates are relative to now), so pages are drawn there.
  const hydrated = useHydrated();
  return (
    <AppEnvProvider env={env}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 flex h-screen w-52 shrink-0 flex-col border-r border-border p-4">
          <div className="mb-6 font-semibold">Job Hunt Copilot</div>
          {/* Reads the address, which isn't known yet when a company page's shell is pre-built. */}
          <Suspense fallback={null}>
            <Nav />
          </Suspense>
          <div className="mt-auto space-y-2 text-sm">
            <div data-testid="user-name" className="truncate font-medium">
              {DEMO_USER.name}
            </div>
            <Link href="/login" className="block text-muted-foreground hover:text-foreground hover:underline">
              Exit demo
            </Link>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-8 py-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-400 bg-amber-50 px-4 py-2 text-sm dark:bg-amber-950/30" data-testid="demo-banner">
            <span>
              <strong className="font-semibold">Demo: made-up data.</strong> Nothing is saved or sent; refresh the page to start over.
            </span>
            <Link href="/login" className="font-medium underline">
              Back to sign-in →
            </Link>
          </div>
          <Suspense fallback={<PageSkeleton />}>{hydrated ? children : <PageSkeleton />}</Suspense>
        </main>
      </div>
    </AppEnvProvider>
  );
}
