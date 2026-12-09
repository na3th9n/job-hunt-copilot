import type { BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { localSupabase } from "./local-env.mjs";

/**
 * Signs in with email + password against the LOCAL Supabase and puts the
 * resulting session cookies in the browser, exactly as the app would set them.
 * (Google sign-in can't be automated, so it's covered by Nathan's QA.)
 */
export async function signIn(context: BrowserContext, email: string, password: string) {
  const local = localSupabase();
  const jar: { name: string; value: string }[] = [];
  const supabase = createServerClient(local.url, local.publishableKey, {
    cookies: {
      getAll: () => jar,
      setAll: (toSet) => toSet.forEach(({ name, value }) => jar.push({ name, value })),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await context.addCookies(jar.map((c) => ({ ...c, domain: "localhost", path: "/", sameSite: "Lax" as const })));
}
