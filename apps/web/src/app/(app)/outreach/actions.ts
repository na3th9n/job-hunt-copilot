"use server";
import { PROMPTS } from "@jhc/core/prompts";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadPromptContext } from "./prompt-context";
import { DEFAULT_FOLLOW_UP_BUSINESS_DAYS, NOTE_LIMIT, OUTREACH_STATUSES, addBusinessDays } from "./rules";

/**
 * Outreach page actions (M8). All run as the signed-in user (RLS). Nothing
 * here contacts anyone: "sent" only records that the user sent it themselves.
 */

const Id = z.uuid();
type Result = { error?: string };

/** The user confirms a contact their AI found (D20) before sending to them. */
export async function confirmContact(contactId: string, confirmed = true): Promise<Result & { confirmedAt?: string | null }> {
  if (!Id.safeParse(contactId).success) return { error: "Unknown contact." };
  await getCurrentUser();
  const db = await createClient();
  const confirmedAt = confirmed ? new Date().toISOString() : null;
  const { error } = await db.from("contacts").update({ confirmed_at: confirmedAt }).eq("id", contactId);
  if (error) return { error: "Couldn't update the contact." };
  return { confirmedAt };
}

/**
 * Moves an outreach row along: drafted → sent → replied / follow-up due → closed.
 * "Sent" records today's date and sets the follow-up date (+5 business days, or
 * the user's outreach setting).
 */
export async function setOutreachStatus(
  outreachId: string,
  status: string,
  today?: string,
): Promise<Result & { row?: { status: string; date_sent: string | null; follow_up_due: string | null } }> {
  if (!Id.safeParse(outreachId).success) return { error: "Unknown outreach row." };
  const parsed = z.enum(OUTREACH_STATUSES).safeParse(status);
  if (!parsed.success) return { error: "Unknown status." };
  await getCurrentUser();
  const db = await createClient();
  const day = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
  const update: Record<string, unknown> = { status: parsed.data };
  if (parsed.data === "sent") {
    const { data: p } = await db.from("profiles").select("outreach_strategy").maybeSingle();
    const n = Number((p?.outreach_strategy as { followUpBusinessDays?: number } | null)?.followUpBusinessDays);
    const days = Number.isFinite(n) && n >= 1 && n <= 30 ? n : DEFAULT_FOLLOW_UP_BUSINESS_DAYS;
    update.date_sent = day;
    update.follow_up_due = addBusinessDays(day, days);
  } else if (parsed.data === "drafted" || parsed.data === "ready_to_send" || parsed.data === "to_find") {
    update.date_sent = null;
    update.follow_up_due = null;
  } else if (parsed.data === "replied" || parsed.data === "closed") {
    update.follow_up_due = null;
  }
  const { data, error } = await db.from("outreach").update(update).eq("id", outreachId).select("status, date_sent, follow_up_due").single();
  if (error || !data) return { error: "Couldn't update the status." };
  return { row: data };
}

/** The user's own notes on an outreach row. */
export async function saveOutreachNotes(outreachId: string, notes: string): Promise<Result> {
  if (!Id.safeParse(outreachId).success) return { error: "Unknown outreach row." };
  const parsed = z.string().max(2000).safeParse(notes);
  if (!parsed.success) return { error: "Notes are limited to 2,000 characters." };
  await getCurrentUser();
  const db = await createClient();
  const { error } = await db.from("outreach").update({ notes: parsed.data.trim() || null }).eq("id", outreachId);
  return error ? { error: "Couldn't save the notes." } : {};
}

/** The user edits a LinkedIn note before copying it. Same 300-character limit as the connector. Marks the row "Ready to send", so the AI won't overwrite the edit. */
export async function saveConnectionNote(outreachId: string, note: string): Promise<Result> {
  if (!Id.safeParse(outreachId).success) return { error: "Unknown outreach row." };
  const text = String(note ?? "").trim();
  if (text.length > NOTE_LIMIT) return { error: `The note is ${text.length} characters; LinkedIn allows ${NOTE_LIMIT}.` };
  await getCurrentUser();
  const db = await createClient();
  const { error } = await db.from("outreach").update({ connection_note: text || null, status: "ready_to_send" }).eq("id", outreachId).in("status", ["to_find", "drafted", "ready_to_send"]);
  return error ? { error: "Couldn't save the note." } : {};
}

/** Networking mode: queue a company for the user's AI to find people at, with no open role. */
export async function queueCompanyResearch(company: string): Promise<Result & { already?: boolean }> {
  const parsed = z.string().trim().min(1).max(200).safeParse(company);
  if (!parsed.success) return { error: "Type a company name." };
  const user = await getCurrentUser();
  const db = await createClient();
  const { data: open } = await db
    .from("queue_items")
    .select("id, payload")
    .eq("kind", "research_company")
    .in("status", ["open", "claimed"]);
  if (open?.some((q) => String((q.payload as { company?: string })?.company ?? "").toLowerCase() === parsed.data.toLowerCase())) return { already: true };
  const { error } = await db.from("queue_items").insert({ user_id: user.id, kind: "research_company", payload: { company: parsed.data } });
  if (error) return { error: "Couldn't add it to the queue." };
  revalidatePath("/outreach");
  return {};
}

/** Takes a waiting item out of the queue (only items the AI hasn't finished). */
export async function cancelQueueItem(id: string): Promise<Result> {
  if (!Id.safeParse(id).success) return { error: "Unknown item." };
  await getCurrentUser();
  const db = await createClient();
  const { data, error } = await db.from("queue_items").update({ status: "cancelled", done_at: new Date().toISOString() }).eq("id", id).in("status", ["open", "claimed"]).select("id");
  if (error || !data?.length) return { error: "Couldn't cancel it (it may be finished already)." };
  revalidatePath("/outreach");
  return {};
}

/** The full Outreach prompt (works through everything queued), for any AI. */
export async function outreachQueuePrompt(mode: "outreach" | "networking" = "outreach"): Promise<{ prompt?: string; error?: string }> {
  await getCurrentUser();
  const def = PROMPTS.find((p) => p.id === mode);
  if (!def) return { error: "The prompt isn't available." };
  return { prompt: def.build(await loadPromptContext()) };
}
