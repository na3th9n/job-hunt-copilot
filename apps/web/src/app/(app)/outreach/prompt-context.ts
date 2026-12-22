import "server-only";
import { headers } from "next/headers";
import type { PromptContext, PromptProfile } from "@jhc/core/prompts";
import { createClient } from "@/lib/supabase/server";

/** The app's own address, as the browser reached it (prompts tell the AI where to send results). */
export async function appUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3001";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

export type OutreachSettings = { style?: string; tnReminder?: boolean; followUpBusinessDays?: number };

/** The signed-in user's prompt context (RLS: only their own profile). Call after getCurrentUser(). */
export async function loadPromptContext(): Promise<PromptContext & { outreach: OutreachSettings }> {
  const db = await createClient();
  const [{ data: p }, { data: tracks }] = await Promise.all([
    db.from("profiles").select("*").maybeSingle(),
    db.from("tracks").select("label").order("rank"),
  ]);
  const outreach = (p?.outreach_strategy ?? {}) as OutreachSettings;
  const profile: PromptProfile | null = p
    ? {
        name: p.name ?? null,
        school: p.school ?? null,
        gradDate: p.grad_date ?? null,
        workAuthorization: p.visa_notes ?? null,
        tracks: (tracks ?? []).map((t) => t.label as string),
        strengths: p.strengths ?? [],
        stack: p.stack ?? [],
        proofPoints: Array.isArray(p.proof_points) ? p.proof_points : [],
        targetLocations: p.target_locations ?? [],
        excludedIndustries: p.excluded_industries ?? [],
        excludedCompanies: p.excluded_companies ?? [],
        minComp: p.min_comp ?? null,
        outreachStyle: outreach.style ?? null,
        ...(typeof outreach.tnReminder === "boolean" ? { tnReminder: outreach.tnReminder } : {}),
      }
    : null;
  return { appUrl: await appUrl(), profile, searches: [], today: new Date().toISOString().slice(0, 10), outreach };
}
