"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function SignInButton() {
  const [busy, setBusy] = useState(false);
  async function signIn() {
    setBusy(true);
    await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  }
  return (
    <button
      onClick={signIn}
      disabled={busy}
      className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900"
    >
      {busy ? "Redirecting…" : "Sign in with Google"}
    </button>
  );
}
