"use server";
import { AtsBoard, SearchSettings } from "@jhc/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { saveSearch } from "../settings/actions";
import { companyKey } from "./group";

type Result<T = object> = ({ error?: undefined } & T) | { error: string };

const CompanyName = z
  .string()
  .trim()
  .min(1, "Type a company name.")
  .max(120, "That name is too long.")
  .refine((s) => companyKey(s) !== "", "Type a company name.");

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * The shared `companies` row for a name: found case-insensitively, or created.
 * `companies` is read-only for users (RLS), so this uses the server's admin
 * client, only ever with a checked name, and only reads/creates `id, name`.
 */
async function companyIdFor(name: string): Promise<string | null> {
  const admin = createAdminClient();
  // PostgREST also treats "*" as a wildcard, so match loosely and then exactly here.
  const pattern = escapeLike(name).replace(/\*/g, "_");
  const { data: found } = await admin.from("companies").select("id, name").ilike("name", pattern).order("created_at").limit(20);
  const same = (found ?? []).find((c) => (c.name as string).toLowerCase() === name.toLowerCase());
  if (same) return same.id as string;
  // added_by_user: only people who watch it can see it, and it goes when nobody does (0006).
  const { data: made, error } = await admin.from("companies").insert({ name, added_by_user: true }).select("id").single();
  if (error || !made) return null;
  return made.id as string;
}

/** The user's preference rows for a company key (there can be more than one spelling). */
async function prefsFor(key: string) {
  const db = await createClient();
  const { data } = await db.from("user_company_prefs").select("company_id, tier_override, location_exempt, notes, companies(name)");
  type Row = { company_id: string; tier_override: number | null; location_exempt: boolean; notes: string | null; companies: { name: string } | null };
  return ((data ?? []) as unknown as Row[]).filter((p) => companyKey(p.companies?.name) === key);
}

function refresh(key: string) {
  revalidatePath("/companies");
  revalidatePath(`/companies/${encodeURIComponent(key)}`);
}

/** Adds a company to the watch-list (creates the user's preferences row). */
export async function watchCompany(name: string): Promise<Result<{ key: string }>> {
  const user = await getCurrentUser();
  const n = CompanyName.safeParse(name);
  if (!n.success) return { error: n.error.issues[0]!.message };
  const key = companyKey(n.data);
  if ((await prefsFor(key)).length) return { key };
  const companyId = await companyIdFor(n.data);
  if (!companyId) return { error: "Couldn't add the company." };
  const db = await createClient();
  const { error } = await db.from("user_company_prefs").upsert({ user_id: user.id, company_id: companyId }, { onConflict: "user_id,company_id", ignoreDuplicates: true });
  if (error) return { error: "Couldn't add the company." };
  refresh(key);
  return { key };
}

/** Takes a company off the watch-list. This also clears its tier, notes and location setting. */
export async function unwatchCompany(key: string): Promise<Result> {
  const user = await getCurrentUser();
  const rows = await prefsFor(companyKey(key));
  if (!rows.length) return {};
  const db = await createClient();
  const { error } = await db
    .from("user_company_prefs")
    .delete()
    .eq("user_id", user.id)
    .in(
      "company_id",
      rows.map((r) => r.company_id),
    );
  if (error) return { error: "Couldn't change the watch-list." };
  refresh(companyKey(key));
  return {};
}

const PrefsInput = z
  .object({
    tierOverride: z.number().int().min(1).max(3).nullable(),
    locationExempt: z.boolean(),
    notes: z.string().trim().max(4000, "Notes can be at most 4000 characters.").nullable(),
  })
  .strict();

/** Saves the user's tier, location exemption and notes for a company (adds it to the watch-list). */
export async function saveCompanyPrefs(name: string, input: unknown): Promise<Result> {
  const user = await getCurrentUser();
  const n = CompanyName.safeParse(name);
  if (!n.success) return { error: n.error.issues[0]!.message };
  const p = PrefsInput.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]!.message };
  const key = companyKey(n.data);
  const existing = await prefsFor(key);
  const companyId = existing[0]?.company_id ?? (await companyIdFor(n.data));
  if (!companyId) return { error: "Couldn't save." };
  const db = await createClient();
  const { error } = await db.from("user_company_prefs").upsert(
    {
      user_id: user.id,
      company_id: companyId,
      tier_override: p.data.tierOverride,
      location_exempt: p.data.locationExempt,
      notes: p.data.notes || null,
    },
    { onConflict: "user_id,company_id" },
  );
  if (error) return { error: "Couldn't save." };
  refresh(key);
  return {};
}

/**
 * "Network at this company": asks the user's AI (Outreach prompt) to find
 * people to know there, even with no open role. Only queues the request;
 * nothing is sent anywhere.
 */
export async function networkAtCompany(name: string): Promise<{ error?: string; already?: boolean }> {
  const user = await getCurrentUser();
  const n = CompanyName.safeParse(name);
  if (!n.success) return { error: n.error.issues[0]!.message };
  const db = await createClient();
  const { data: open } = await db.from("queue_items").select("id, payload").eq("kind", "research_company").in("status", ["open", "claimed"]);
  const key = companyKey(n.data);
  if ((open ?? []).some((q) => companyKey((q.payload as { company?: string })?.company) === key)) return { already: true };
  const { error } = await db.from("queue_items").insert({ user_id: user.id, kind: "research_company", payload: { company: n.data } });
  if (error) return { error: "Couldn't queue the request." };
  refresh(key);
  revalidatePath("/outreach");
  return {};
}

/** Adds a job board ("greenhouse/acme") to one of the user's searches (saved as a new version). */
export async function addJobBoard(searchId: string, board: string): Promise<{ error?: string; already?: boolean }> {
  await getCurrentUser();
  const b = AtsBoard.safeParse(board);
  if (!b.success) return { error: b.error.issues[0]!.message };
  if (!z.uuid().safeParse(searchId).success) return { error: "Pick a search." };
  const db = await createClient();
  const { data: cfg } = await db.from("search_configs").select("id, name, settings").eq("id", searchId).maybeSingle();
  if (!cfg) return { error: "Search not found." };
  const s = SearchSettings.safeParse(cfg.settings ?? {});
  if (!s.success) return { error: "That search's settings need fixing first (Settings → Searches)." };
  if (s.data.atsBoards.includes(b.data)) return { already: true };
  if (s.data.atsBoards.length >= 200) return { error: "That search already has 200 job boards." };
  const res = await saveSearch(cfg.id as string, cfg.name as string, { ...s.data, atsBoards: [...s.data.atsBoards, b.data] });
  if (res.error) return { error: res.error };
  revalidatePath("/companies");
  return {};
}
