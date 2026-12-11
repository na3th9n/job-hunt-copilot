import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "./supabase/server";

export type CurrentUser = { id: string; email: string; name: string; isAdmin: boolean };

/**
 * The signed-in, allow-listed user. Redirects to /login if signed out and to
 * /not-invited if the email isn't on the allow-list. Call from server code only.
 *
 * Speed (M2): getClaims() checks the login token's signature locally (the
 * project uses asymmetric signing keys), instead of asking Supabase on every
 * page load like getUser() did. Allowed + admin come from one RPC. The real
 * guard is still RLS in the database, which checks the token on every query.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  // Per-request work: tells Cache Components not to pre-build anything past this
  // point (the token check reads the clock to see if the login has expired).
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) redirect("/login");

  const { data: access } = await supabase.rpc("my_access");
  const { allowed, admin } = (access ?? {}) as { allowed?: boolean; admin?: boolean };
  if (!allowed) redirect("/not-invited");

  const email = typeof claims.email === "string" ? claims.email : "";
  const meta = (claims.user_metadata ?? {}) as Record<string, string | undefined>;
  return {
    id: claims.sub,
    email,
    name: meta.full_name ?? meta.name ?? (email || "You"),
    isAdmin: Boolean(admin),
  };
});
