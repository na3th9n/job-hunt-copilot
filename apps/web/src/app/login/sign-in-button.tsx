"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export function SignInButton() {
  const [busy, setBusy] = useState(false);
  async function signIn() {
    setBusy(true);
    await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        // Always show Google's account picker, so you can switch accounts even
        // while the browser is still signed in to Google.
        queryParams: { prompt: "select_account" },
      },
    });
  }
  return (
    <Button size="lg" onClick={signIn} disabled={busy} className="self-start">
      {busy ? "Redirecting…" : "Sign in with Google"}
    </Button>
  );
}
