"use server";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { CONFIRM_PHRASE } from "./phrase";

/**
 * Deletes the signed-in user's account and everything they own (every
 * user-owned table cascades from auth.users; a DB test proves nothing is left
 * behind). Their allow-list entry stays: whether they may come back is the
 * admin's call. Then signs them out.
 */
export async function deleteMyData(confirmText: string): Promise<{ error: string }> {
  const user = await getCurrentUser();
  if (confirmText.trim().toLowerCase() !== CONFIRM_PHRASE) return { error: `Type “${CONFIRM_PHRASE}” to confirm.` };
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: "Couldn't delete your data. Nothing was deleted; try again." };
  const db = await createClient();
  await db.auth.signOut({ scope: "local" });
  redirect("/login?deleted=1");
}
