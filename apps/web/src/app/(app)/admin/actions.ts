"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { error?: string };

const Email = z.string().trim().toLowerCase().pipe(z.email("That doesn't look like an email address.").max(254));

/**
 * Every admin action checks the signed-in user is an admin first. The
 * allow-list can only be changed with the server's admin client (users can only
 * read their own entry under RLS), so nothing here runs for anyone else.
 */
async function requireAdmin() {
  const user = await getCurrentUser();
  return user.isAdmin ? user : null;
}

export async function addToAllowList(email: string, isAdmin: boolean, note: string): Promise<Result> {
  if (!(await requireAdmin())) return { error: "Only admins can do that." };
  const e = Email.safeParse(email);
  if (!e.success) return { error: e.error.issues[0]!.message };
  const n = z.string().trim().max(200).safeParse(note);
  const admin = createAdminClient();
  const { data: existing } = await admin.from("allow_list").select("email").eq("email", e.data).maybeSingle();
  if (existing) return { error: "That email is already on the list." };
  const { error } = await admin.from("allow_list").insert({ email: e.data, is_admin: Boolean(isAdmin), note: n.success && n.data ? n.data : null });
  if (error) return { error: "Couldn't add the email." };
  revalidatePath("/admin");
  return {};
}

export async function removeFromAllowList(email: string): Promise<Result> {
  const me = await requireAdmin();
  if (!me) return { error: "Only admins can do that." };
  const e = Email.safeParse(email);
  if (!e.success) return { error: e.error.issues[0]!.message };
  if (e.data === me.email.toLowerCase()) return { error: "You can't remove yourself." };
  const admin = createAdminClient();
  const { error } = await admin.from("allow_list").delete().eq("email", e.data);
  if (error) return { error: "Couldn't remove the email." };
  revalidatePath("/admin");
  return {};
}

export async function setAdmin(email: string, isAdmin: boolean): Promise<Result> {
  const me = await requireAdmin();
  if (!me) return { error: "Only admins can do that." };
  const e = Email.safeParse(email);
  if (!e.success) return { error: e.error.issues[0]!.message };
  if (e.data === me.email.toLowerCase() && !isAdmin) return { error: "You can't remove your own admin rights." };
  const admin = createAdminClient();
  const { data, error } = await admin.from("allow_list").update({ is_admin: Boolean(isAdmin) }).eq("email", e.data).select("email");
  if (error || !data?.length) return { error: "Couldn't change admin rights." };
  revalidatePath("/admin");
  return {};
}
