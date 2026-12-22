"use server";
import { normalizeCompany } from "@jhc/core/tracking";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string };

/** Marks an Inbox item done (or not done again). Runs as the signed-in user (RLS: own rows only). */
export async function setInboxDone(id: string, done: boolean): Promise<Result> {
  await getCurrentUser();
  if (!z.uuid().safeParse(id).success) return { error: "Unknown item." };
  const db = await createClient();
  const { data, error } = await db
    .from("inbox_items")
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { error: "Couldn't update the item." };
  revalidatePath("/inbox");
  return {};
}

const AliasInput = z.object({
  alias: z.string().trim().min(1, "Enter the other name.").max(120),
  company: z.string().trim().min(1, "Enter the company it belongs to.").max(200),
});

/** Adds (or replaces) a company alias, e.g. Twitch → Amazon. Emails from the alias then match the company's applications. */
export async function saveAlias(input: unknown): Promise<Result> {
  const user = await getCurrentUser();
  const parsed = AliasInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const alias = normalizeCompany(parsed.data.alias);
  if (!alias) return { error: "The other name needs letters or digits." };
  if (alias === normalizeCompany(parsed.data.company)) return { error: "The two names are the same." };
  const db = await createClient();
  const { error } = await db
    .from("company_aliases")
    .upsert({ user_id: user.id, alias, company_name: parsed.data.company }, { onConflict: "user_id,alias" });
  if (error) return { error: "Couldn't save the alias." };
  revalidatePath("/inbox");
  return {};
}

export async function deleteAlias(id: string): Promise<Result> {
  await getCurrentUser();
  if (!z.uuid().safeParse(id).success) return { error: "Unknown alias." };
  const db = await createClient();
  const { error } = await db.from("company_aliases").delete().eq("id", id);
  if (error) return { error: "Couldn't remove the alias." };
  revalidatePath("/inbox");
  return {};
}
