"use server";
import { applyAutoReject, applyLeadUpkeep, buildDigests, fetchSources } from "@jhc/core/maintenance";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string };

/** Marks one notification read (RLS: own rows only). */
export async function markRead(id: unknown): Promise<Result> {
  await getCurrentUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { error: "Bad notification id." };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", parsed.data).is("read_at", null);
  if (error) return { error: "Couldn't mark it read." };
  revalidatePath("/today");
  return {};
}

/** Marks every unread notification read. */
export async function markAllRead(): Promise<Result> {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  if (error) return { error: "Couldn't mark them read." };
  revalidatePath("/today");
  return {};
}

/** Turns the daily summary email on or off (profiles.notification_prefs.digestEmail). */
export async function setDigestEmail(on: unknown): Promise<Result> {
  const user = await getCurrentUser();
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return { error: "Bad value." };
  const supabase = await createClient();
  const { data: p } = await supabase.from("profiles").select("notification_prefs").maybeSingle();
  const prefs = { ...((p?.notification_prefs as object) ?? {}), digestEmail: parsed.data };
  const { error } = p
    ? await supabase.from("profiles").update({ notification_prefs: prefs }).eq("user_id", user.id)
    : await supabase.from("profiles").insert({ user_id: user.id, notification_prefs: prefs });
  if (error) return { error: "Couldn't save the setting." };
  revalidatePath("/today");
  return {};
}

/**
 * Runs the app's daily jobs now for the signed-in user only, without sending
 * email (the email goes out only after your AI's daily run). Runs as the server, so each step is
 * limited to this user by `userId`.
 */
export async function runDailyNow(): Promise<Result & { summary?: string }> {
  const user = await getCurrentUser();
  const sql = db();
  const now = new Date();
  const log: string[] = [];
  const opts = { now, log: (m: string) => log.push(m), userId: user.id };
  const steps = [
    ["fetch", fetchSources],
    ["upkeep", applyLeadUpkeep],
    ["autoReject", applyAutoReject],
    ["digest", buildDigests.withOptions({ sendEmail: false })],
  ] as const;
  const failed: string[] = [];
  let notices = 0;
  for (const [name, step] of steps) {
    try {
      const c = await step(sql, opts);
      if (name === "digest") notices = (c.newLeadNotices ?? 0) + (c.noRunWarnings ?? 0) + (c.followUpNotices ?? 0);
    } catch (e) {
      console.error(`[today/runDailyNow] ${name} failed`, e);
      failed.push(name);
    }
  }
  revalidatePath("/today");
  if (failed.length) return { error: `Some jobs failed: ${failed.join(", ")}.` };
  return { summary: notices ? `Done. ${notices} new notification${notices === 1 ? "" : "s"}.` : "Done. Nothing new." };
}
