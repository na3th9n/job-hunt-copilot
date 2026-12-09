import { getCurrentUser } from "@/lib/auth";
import { Nav } from "./nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-52 shrink-0 flex-col border-r border-neutral-200 p-4 dark:border-neutral-800">
        <div className="mb-6 font-semibold">Job Hunt Copilot</div>
        <Nav />
        <div className="mt-auto space-y-2 text-sm">
          <div data-testid="user-name" className="truncate font-medium">
            {user.name}
          </div>
          {user.isAdmin && <div className="text-xs text-neutral-500">Admin</div>}
          <form action="/auth/signout" method="post">
            <button className="text-neutral-500 hover:underline">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="flex-1 p-8">{children}</main>
    </div>
  );
}
