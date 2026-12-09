import { SignInButton } from "./sign-in-button";

export const metadata = { title: "Sign in · Job Hunt Copilot" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Job Hunt Copilot</h1>
        <p className="mt-1 text-sm text-neutral-500">Sign in to continue. Access is invite-only.</p>
      </div>
      {error && <p className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">Sign-in failed. Please try again.</p>}
      <SignInButton />
    </main>
  );
}
