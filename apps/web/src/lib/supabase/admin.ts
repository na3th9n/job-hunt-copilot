import { createClient } from "@supabase/supabase-js";

/**
 * Server-only client with the secret key: bypasses RLS. Use only in background
 * jobs and trusted server code, never with input you haven't checked.
 */
export function createAdminClient() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY are not set");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
