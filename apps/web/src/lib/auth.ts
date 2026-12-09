import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type CurrentUser = { id: string; email: string; name: string; isAdmin: boolean };

/**
 * The signed-in, allow-listed user. Redirects to /login if signed out and to
 * /not-invited if the email isn't on the allow-list. Call from server code only.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  const user = data.user;

  const { data: allowed } = await supabase.rpc("is_allowed");
  if (!allowed) redirect("/not-invited");
  const { data: isAdmin } = await supabase.rpc("is_admin");

  const meta = user.user_metadata as Record<string, string | undefined>;
  return {
    id: user.id,
    email: user.email ?? "",
    name: meta.full_name ?? meta.name ?? user.email ?? "You",
    isAdmin: Boolean(isAdmin),
  };
});
