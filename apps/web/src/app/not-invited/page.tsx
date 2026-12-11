import { Button } from "@/components/ui/button";

export const metadata = { title: "Not invited · Job Hunt Copilot" };

export default function NotInvitedPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="font-serif text-5xl font-black leading-none tracking-tight">You&apos;re not invited yet</h1>
      <p className="text-muted-foreground">
        Job Hunt Copilot is invite-only for now. Ask the owner to add your email to the allow-list.
      </p>
      <form action="/auth/signout" method="post">
        <Button variant="outline">Sign out</Button>
      </form>
    </main>
  );
}
