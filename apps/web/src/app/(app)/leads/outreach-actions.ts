"use server";
import { PROMPTS } from "@jhc/core/prompts";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadPromptContext } from "../outreach/prompt-context";

/**
 * The lead panel's outreach buttons (M8). "Draft outreach" adds the lead to the
 * user's queue for their own AI (D16); "Copy prompt" builds a ready-to-paste
 * prompt for just this lead. Nothing here contacts anyone.
 */

export type QueueState = { id: string; status: "open" | "claimed" | "done" | "failed" | "cancelled"; note: string | null; at: string } | null;

const LeadId = z.uuid();

/** The latest outreach queue item for a lead, if any. */
export async function getOutreachState(leadId: string): Promise<{ state: QueueState; drafts: number }> {
  if (!LeadId.safeParse(leadId).success) return { state: null, drafts: 0 };
  await getCurrentUser();
  const db = await createClient();
  const [{ data }, { count }] = await Promise.all([
    db.from("queue_items").select("id, status, result_note, created_at, done_at").eq("kind", "outreach").eq("lead_id", leadId).order("created_at", { ascending: false }).limit(1),
    db.from("outreach").select("id", { count: "exact", head: true }).eq("lead_id", leadId),
  ]);
  const q = data?.[0];
  return { state: q ? { id: q.id, status: q.status, note: q.result_note, at: q.done_at ?? q.created_at } : null, drafts: count ?? 0 };
}

/** Queues the lead for outreach. Refuses (and returns the existing item) if one is already waiting or in progress. */
export async function queueOutreach(leadId: string): Promise<{ state?: QueueState; already?: boolean; error?: string }> {
  if (!LeadId.safeParse(leadId).success) return { error: "Unknown lead." };
  const user = await getCurrentUser();
  const db = await createClient();
  const { data: lead } = await db.from("leads").select("id, company_name, role_title").eq("id", leadId).maybeSingle();
  if (!lead) return { error: "Lead not found." };
  const { data: open } = await db
    .from("queue_items")
    .select("id, status, result_note, created_at")
    .eq("kind", "outreach")
    .eq("lead_id", leadId)
    .in("status", ["open", "claimed"])
    .limit(1);
  if (open?.length) {
    const q = open[0]!;
    return { already: true, state: { id: q.id, status: q.status, note: q.result_note, at: q.created_at } };
  }
  const { data: row, error } = await db
    .from("queue_items")
    .insert({ user_id: user.id, kind: "outreach", lead_id: leadId, payload: { leadId, company: lead.company_name, role: lead.role_title } })
    .select("id, status, result_note, created_at")
    .single();
  if (error || !row) return { error: "Couldn't add it to the queue." };
  return { state: { id: row.id, status: row.status, note: null, at: row.created_at } };
}

type LeadPromptBuilder = (
  ctx: Awaited<ReturnType<typeof loadPromptContext>>,
  lead: { id: string; company: string; role: string; location?: string | null; url?: string | null; why?: string | null; notes?: string | null },
  opts?: { tnReminder?: boolean },
) => string;

/** A ready-to-paste Outreach prompt for just this lead, for any AI. */
export async function leadOutreachPrompt(leadId: string): Promise<{ prompt?: string; error?: string }> {
  if (!LeadId.safeParse(leadId).success) return { error: "Unknown lead." };
  await getCurrentUser();
  const db = await createClient();
  const { data: l } = await db
    .from("leads")
    .select("id, company_name, role_title, location, apply_url, source_url, why, notes, notes_raw")
    .eq("id", leadId)
    .maybeSingle();
  if (!l) return { error: "Lead not found." };
  const ctx = await loadPromptContext();
  // The outreach PromptDef carries the single-lead builder (prompts/outreach.ts).
  const def = PROMPTS.find((p) => p.id === "outreach") as unknown as { buildForLead?: LeadPromptBuilder } | undefined;
  if (!def?.buildForLead) return { error: "The outreach prompt isn't available." };
  const prompt = def.buildForLead(
    ctx,
    {
      id: l.id,
      company: l.company_name,
      role: l.role_title,
      location: l.location,
      url: l.apply_url ?? l.source_url,
      why: l.why,
      notes: l.notes ?? l.notes_raw,
    },
  );
  return { prompt };
}
