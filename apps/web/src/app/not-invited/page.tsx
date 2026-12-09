export const metadata = { title: "Not invited · Job Hunt Copilot" };

export default function NotInvitedPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">You&apos;re not invited yet</h1>
      <p className="text-sm text-neutral-500">
        Job Hunt Copilot is invite-only for now. Ask the owner to add your email to the allow-list.
      </p>
      <form action="/auth/signout" method="post">
        <button className="rounded-md border px-4 py-2 text-sm">Sign out</button>
      </form>
    </main>
  );
}
