import "server-only";
import { headers } from "next/headers";
import { SearchSettings } from "@jhc/shared";
import type { PromptContext, PromptProfile } from "@jhc/core/prompts";
import { createClient } from "@/lib/supabase/server";

export const FALLBACK_APP_URL = "https://job-hunt-copilot-theta.vercel.app";

/** The app's address: the host the browser used, else NEXT_PUBLIC_APP_URL, else the live app. */
export async function resolveAppUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) {
    const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
    return `${proto}://${host}`;
  }
  return (process.env.NEXT_PUBLIC_APP_URL || FALLBACK_APP_URL).replace(/\/+$/, "");
}

/** Everything the prompts are built from, for the signed-in user (RLS). Call after getCurrentUser(). */
export async function loadPromptContext(): Promise<PromptContext> {
  const db = await createClient();
  const [{ data: p }, { data: tracks }, { data: searches }] = await Promise.all([
    db.from("profiles").select("*").maybeSingle(),
    db.from("tracks").select("label").order("rank"),
    db.from("search_configs").select("id, name, settings").eq("enabled", true).order("created_at"),
  ]);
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
        outreachStyle: (p.outreach_strategy as { style?: string } | null)?.style ?? null,
        ...(typeof (p.outreach_strategy as { tnReminder?: unknown } | null)?.tnReminder === "boolean"
          ? { tnReminder: (p.outreach_strategy as { tnReminder: boolean }).tnReminder }
          : {}),
      }
    : null;
  return {
    appUrl: await resolveAppUrl(),
    profile,
    searches: (searches ?? []).map((s) => {
      const parsed = SearchSettings.safeParse(s.settings ?? {});
      return { id: s.id as string, name: s.name as string, settings: parsed.success ? parsed.data : SearchSettings.parse({}) };
    }),
    today: new Date().toISOString().slice(0, 10),
  };
}
