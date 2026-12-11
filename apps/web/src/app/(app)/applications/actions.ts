"use server";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Saves an application's notes. Runs as the signed-in user (RLS: own rows only). */
export async function saveApplicationNotes(id: string, notes: string): Promise<{ error?: string }> {
  await getCurrentUser();
  if (notes.length > 20_000) return { error: "Notes are too long." };
  const db = await createClient();
  const { data, error } = await db
    .from("applications")
    .update({ notes: notes.trim() === "" ? null : notes })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { error: "Couldn't save the notes." };
  return {};
}
