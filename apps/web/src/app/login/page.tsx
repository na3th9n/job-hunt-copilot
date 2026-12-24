import Link from "next/link";
import { Suspense } from "react";
import { SignInButton } from "./sign-in-button";

export const metadata = { title: "Sign in · Job Hunt Copilot" };

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-8 p-6">
      <div>
        <h1 className="text-2xl font-semibold">
          Job Hunt
          <br />
          Copilot
        </h1>
        <p className="mt-4 text-muted-foreground">Sign in to continue. Access is invite-only.</p>
      </div>
      <Suspense>
        <SignInError searchParams={searchParams} />
      </Suspense>
      <SignInButton />
      <p className="text-sm text-muted-foreground">
        Not invited?{" "}
        <Link href="/demo" prefetch={false} className="text-highlight underline-offset-4 hover:underline" data-testid="try-demo">
          Try the demo
        </Link>{" "}
        with made-up data.
      </p>
    </main>
  );
}

async function SignInError({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { error, deleted } = await searchParams;
  if (deleted)
    return (
      <p className="border border-border p-2 text-xs text-muted-foreground" data-testid="deleted-notice">
        Your account and all your data were deleted.
      </p>
    );
  if (!error) return null;
  return <p className="border border-destructive/60 p-2 text-xs text-destructive">Sign-in failed. Please try again.</p>;
}
