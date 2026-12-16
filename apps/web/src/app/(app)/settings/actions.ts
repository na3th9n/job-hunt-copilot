"use server";
import { ProfileInput, SearchConfigName, SearchSettings, defaultSearchSettings } from "@jhc/shared";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ error?: undefined } & T) | { error: string };

function firstIssue(e: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  const i = e.issues[0]!;
  return i.path.length ? `${i.path.join(" → ")}: ${i.message}` : i.message;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "track";

/** Saves the profile and its ranked tracks. Runs as the signed-in user (RLS: own rows only). */
export async function saveProfile(input: unknown): Promise<Result> {
  const user = await getCurrentUser();
  const parsed = ProfileInput.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const p = parsed.data;
  const db = await createClient();

  const { data: existing } = await db.from("profiles").select("outreach_strategy").maybeSingle();
  const outreach = { ...((existing?.outreach_strategy as object) ?? {}), style: p.outreachStyle ?? undefined };
  const { error } = await db.from("profiles").upsert({
    user_id: user.id,
    name: p.name,
    school: p.school,
    grad_date: p.gradDate,
    visa_notes: p.visaNotes,
    strengths: p.strengths,
    stack: p.stack,
    proof_points: p.proofPoints,
    target_locations: p.targetLocations,
    excluded_industries: p.excludedIndustries,
    excluded_companies: p.excludedCompanies,
    min_comp: p.minComp,
    start_date_constraints: p.startDateConstraints,
    outreach_strategy: outreach,
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: "Couldn't save the profile." };

  // Tracks: same labels keep their row; order = rank.
  const seen = new Set<string>();
  const rows = p.tracks
    .map((label) => ({ label, key: slug(label) }))
    .filter((t) => (seen.has(t.key) ? false : (seen.add(t.key), true)))
    .map((t, rank) => ({ user_id: user.id, key: t.key, label: t.label, rank }));
  const del = db.from("tracks").delete().eq("user_id", user.id);
  const { error: delErr } = rows.length ? await del.not("key", "in", `(${rows.map((r) => `"${r.key}"`).join(",")})`) : await del;
  if (delErr) return { error: "Couldn't save the tracks." };
  if (rows.length) {
    const { error: upErr } = await db.from("tracks").upsert(rows, { onConflict: "user_id,key" });
    if (upErr) return { error: "Couldn't save the tracks." };
  }
  revalidatePath("/settings");
  return {};
}

/** Creates (id null) or saves a search; every save keeps a version (D7). */
export async function saveSearch(id: string | null, name: string, settings: unknown): Promise<Result<{ id: string }>> {
  await getCurrentUser();
  const n = SearchConfigName.safeParse(name);
  if (!n.success) return { error: firstIssue(n.error) };
  const s = SearchSettings.safeParse(settings);
  if (!s.success) return { error: firstIssue(s.error) };
  const db = await createClient();
  const { data, error } = await db.rpc("save_search_config", { p_id: id, p_name: n.data, p_settings: s.data });
  if (error || !data) return { error: "Couldn't save the search." };
  revalidatePath("/settings/searches");
  return { id: data as string };
}

/** New search with defaults from the profile. */
export async function newSearch(name: string): Promise<Result<{ id: string }>> {
  await getCurrentUser();
  const db = await createClient();
  const [{ data: p }, { data: tracks }] = await Promise.all([
    db.from("profiles").select("target_locations, excluded_industries, excluded_companies, min_comp").maybeSingle(),
    db.from("tracks").select("label").order("rank"),
  ]);
  const settings = defaultSearchSettings({
    tracks: (tracks ?? []).map((t) => t.label as string),
    targetLocations: p?.target_locations ?? [],
    excludedIndustries: p?.excluded_industries ?? [],
    excludedCompanies: p?.excluded_companies ?? [],
    minComp: p?.min_comp ?? null,
  });
  return saveSearch(null, name, settings);
}

/** Copies a search as a new one (its history starts fresh). */
export async function copySearch(id: string): Promise<Result<{ id: string }>> {
  await getCurrentUser();
  const db = await createClient();
  const { data } = await db.from("search_configs").select("name, settings").eq("id", id).maybeSingle();
  if (!data) return { error: "Search not found." };
  return saveSearch(null, `Copy of ${data.name}`.slice(0, 80), data.settings);
}

/** Restores an old version by saving it again as the newest version. */
export async function restoreVersion(versionId: string): Promise<Result<{ id: string }>> {
  await getCurrentUser();
  const db = await createClient();
  const { data } = await db
    .from("search_config_versions")
    .select("search_config_id, settings")
    .eq("id", versionId)
    .maybeSingle();
  if (!data) return { error: "Version not found." };
  const v = data.settings as { name?: string; settings?: unknown };
  return saveSearch(data.search_config_id as string, v.name ?? "Search", v.settings ?? {});
}

export async function setSearchEnabled(id: string, enabled: boolean): Promise<Result> {
  await getCurrentUser();
  const db = await createClient();
  const { data, error } = await db.from("search_configs").update({ enabled }).eq("id", id).select("id");
  if (error || !data?.length) return { error: "Couldn't change the search." };
  revalidatePath("/settings/searches");
  return {};
}

export async function deleteSearch(id: string): Promise<Result> {
  await getCurrentUser();
  const db = await createClient();
  const { data, error } = await db.from("search_configs").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: "Couldn't delete the search." };
  revalidatePath("/settings/searches");
  return {};
}

/** Creates an import key. The plain key is returned once and never stored. */
export async function createImportKey(name: string): Promise<Result<{ key: string }>> {
  await getCurrentUser();
  const db = await createClient();
  const { data, error } = await db.rpc("create_import_key", { p_name: name });
  if (error || !data) {
    const msg = error?.message ?? "";
    return { error: /name|10 active/.test(msg) ? msg : "Couldn't create the key." };
  }
  revalidatePath("/settings/ai");
  return { key: data as string };
}

export async function revokeImportKey(id: string): Promise<Result> {
  await getCurrentUser();
  const db = await createClient();
  const { data, error } = await db.rpc("revoke_import_key", { p_id: id });
  if (error || data !== true) return { error: "Couldn't revoke the key." };
  revalidatePath("/settings/ai");
  return {};
}
