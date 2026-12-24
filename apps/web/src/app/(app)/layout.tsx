import Link from "next/link";
import { Suspense } from "react";
import { RealAppEnv } from "@/components/real-app-env";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "./nav";
import { RefreshOnBack } from "./refresh-on-back";
import { SetupBannerView } from "./welcome/setup-banner";

/**
 * The sidebar is drawn straight away (it is the same for everyone); the
 * signed-in user's name streams in. Every page also calls getCurrentUser(),
 * so the sign-in + allow-list check still guards each page's data.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RealAppEnv>
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-52 shrink-0 flex-col border-r border-border p-4">
        <div className="mb-6 font-semibold">Job Hunt Copilot</div>
        <Nav />
        <div className="mt-auto space-y-2 text-sm">
          <Suspense fallback={<div className="h-4 w-24 animate-pulse rounded bg-accent" />}>
            <UserBox />
          </Suspense>
          <form action="/auth/signout" method="post">
            <button className="text-muted-foreground hover:text-foreground hover:underline">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-8">
        <Suspense fallback={null}>
          <SetupBanner />
        </Suspense>
        {children}
        <RefreshOnBack />
      </main>
    </div>
    </RealAppEnv>
  );
}

async function UserBox() {
  const user = await getCurrentUser();
  return (
    <>
      <div data-testid="user-name" className="truncate font-medium">
        {user.name}
      </div>
      {user.isAdmin && (
        <Link href="/admin" className="block text-xs text-muted-foreground hover:text-foreground hover:underline" data-testid="admin-link">
          Admin
        </Link>
      )}
    </>
  );
}

/** "Finish setting up" until the user has saved a profile (M9 onboarding). */
async function SetupBanner() {
  await getCurrentUser();
  const db = await createClient();
  const { data } = await db.from("profiles").select("user_id").maybeSingle();
  return data ? null : <SetupBannerView />;
}
