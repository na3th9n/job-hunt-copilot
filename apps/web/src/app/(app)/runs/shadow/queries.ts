import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { shadowKey, type ShadowApp, type ShadowLead } from "./compare";

type LeadDb = { company_name: string; role_title: string; location: string | null; apply_url: string | null; source_url: string | null; created_at: string; why: string | null };
const toLead = (r: LeadDb): ShadowLead => ({ company: r.company_name, role: r.role_title, location: r.location, link: r.apply_url ?? r.source_url, at: r.created_at });

/** End of the `to` day, as an exclusive bound. */
const endOf = (to: string) => {
  const d = new Date(`${to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
};

/** Leads the app's prompts saved (source not import, from a run) in the range. */
export async function newLeads(db: SupabaseClient, from: string, to: string): Promise<ShadowLead[]> {
  const rows = await fetchAll<LeadDb>((a, b) =>
    db
      .from("leads")
      .select("company_name, role_title, location, apply_url, source_url, created_at, why")
      .neq("source", "import")
      .not("run_id", "is", null)
      .gte("created_at", `${from}T00:00:00Z`)
      .lt("created_at", endOf(to))
      .order("created_at")
      .range(a, b),
  );
  return rows.map(toLead);
}

/**
 * Leads re-imported from the Sheet (source = import) in the range. An imported
 * lead the app's AI later found too keeps one row (same key), but the AI
 * fills in its "why": those keys count as found by both.
 */
export async function importedLeads(db: SupabaseClient, from: string, to: string): Promise<{ leads: ShadowLead[]; refound: Set<string> }> {
  const rows = await fetchAll<LeadDb>((a, b) =>
    db
      .from("leads")
      .select("company_name, role_title, location, apply_url, source_url, created_at, why")
      .eq("source", "import")
      .gte("created_at", `${from}T00:00:00Z`)
      .lt("created_at", endOf(to))
      .order("created_at")
      .range(a, b),
  );
  return { leads: rows.map(toLead), refound: new Set(rows.filter((r) => r.why).map((r) => shadowKey(r.company_name, r.role_title))) };
}

export async function appApplications(db: SupabaseClient): Promise<ShadowApp[]> {
  const rows = await fetchAll<{ company_name: string; position: string; status: string }>((a, b) =>
    db.from("applications").select("company_name, position, status").order("created_at").range(a, b),
  );
  return rows.map((r) => ({ company: r.company_name, position: r.position, status: r.status }));
}
