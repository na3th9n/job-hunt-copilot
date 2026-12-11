import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { Nav } from "./nav";

/**
 * The sidebar is drawn straight away (it is the same for everyone); the
 * signed-in user's name streams in. Every page also calls getCurrentUser(),
 * so the sign-in + allow-list check still guards each page's data.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-48 shrink-0 flex-col border-r border-border p-4">
        <div className="mb-8 font-serif text-xl font-black leading-tight">
          Job Hunt
          <br />
          Copilot
        </div>
        <Nav />
        <div className="mt-auto space-y-2 text-xs">
          <Suspense fallback={<div className="h-4 w-24 animate-pulse bg-accent" />}>
            <UserBox />
          </Suspense>
          <form action="/auth/signout" method="post">
            <button className="text-muted-foreground hover:text-foreground hover:underline">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-8">{children}</main>
    </div>
  );
}

async function UserBox() {
  const user = await getCurrentUser();
  return (
    <>
      <div data-testid="user-name" className="truncate text-foreground">
        {user.name}
      </div>
      {user.isAdmin && <div className="text-muted-foreground">Admin</div>}
    </>
  );
}
