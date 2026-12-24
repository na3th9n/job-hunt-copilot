"use server";
import { dedupeKey, normalize } from "@jhc/core";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/labels";

/**
 * Quick actions: Skip / Hold / Mark applied / back to Not applied.
 * "Mark applied" also links the lead to its application: an existing one with the same
 * company + position (e.g. from the Sheet import), or a new one dated today.
 * Runs as the signed-in user, so RLS limits it to their own leads.
 */
export async function setLeadStatus(leadId: string, status: LeadStatus): Promise<{ error?: string; applicationCreated?: boolean; changedAt?: string }> {
  if (!(status in LEAD_STATUS_LABEL)) return { error: "Unknown status" };
  const user = await getCurrentUser();
  const db = await createClient();
  const changedAt = new Date().toISOString();
  const { data: lead, error } = await db
    .from("leads")
    .update({ status, status_changed_at: changedAt })
    .eq("id", leadId)
    .select("id, company_id, company_name, role_title")
    .single();
  if (error || !lead) return { error: "Couldn't update the lead." };

  if (status !== "applied") return { changedAt };
  const { data: linked } = await db.from("applications").select("id").eq("lead_id", lead.id).limit(1);
  if (linked?.length) return { changedAt };
  const { data: sameCompany } = await db
    .from("applications")
    .select("id, company_name, position")
    .is("lead_id", null)
    .ilike("company_name", lead.company_name.replace(/[%_\\]/g, "\\$&"));
  const match = sameCompany?.find(
    (a) => normalize(a.company_name) === normalize(lead.company_name) && normalize(a.position) === normalize(lead.role_title),
  );
  if (match) {
    await db.from("applications").update({ lead_id: lead.id }).eq("id", match.id);
    return { changedAt };
  }
  const today = new Date().toISOString().slice(0, 10);
  const { error: appError } = await db.from("applications").upsert(
    {
      user_id: user.id,
      lead_id: lead.id,
      company_id: lead.company_id,
      company_name: lead.company_name,
      position: lead.role_title,
      date_applied: today,
      status: "applied",
      last_activity_at: new Date().toISOString(),
      dedupe_key: dedupeKey(lead.company_name, lead.role_title, today),
    },
    { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
  );
  if (appError) return { error: "Lead marked applied, but the application couldn't be created." };
  return { applicationCreated: true, changedAt };
}
