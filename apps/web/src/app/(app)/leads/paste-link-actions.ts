"use server";
/**
 * "Paste a job link" (M5): queues a link for the user's own AI to fill in
 * (company, role, notes) on its next run. The app itself never opens the link.
 * Also "Check job sources now": runs the app's own job-source fetch (D19)
 * for the signed-in user only. Both run as that user (RLS) except the fetch,
 * which uses the server connection but is limited to their user id.
 */
import { safeWebUrl } from "@jhc/core";
import { fetchSources } from "@jhc/core/maintenance";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fetchAll } from "@/lib/fetch-all";
import { createClient } from "@/lib/supabase/server";

export type JobLink = { id: string; url: string; status: "open" | "claimed" | "done" | "failed" | "cancelled"; note: string | null; createdAt: string };

/** A web link (a bare "jobs.example.com/…" gets https://), same rule as the Sheet importer. */
const JobUrl = z
  .string()
  .trim()
  .min(1, "Paste a link first.")
  .max(2000, "That link is too long.")
  .transform((s) => safeWebUrl(s))
  .refine((s): s is string => s !== null, "That doesn't look like a web link. It should start with http:// or https://.");

/** The same job link written differently (tracking bits, trailing slash, www) gives the same key. */
function linkKey(raw: string): string {
  try {
    const u = new URL(raw.trim());
    for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || k === "ref" || k === "source") u.searchParams.delete(k);
    u.searchParams.sort();
    const q = u.searchParams.toString();
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

/** The user's most recent pasted links, newest first. */
export async function listJobLinks(): Promise<JobLink[]> {
  await getCurrentUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("queue_items")
    .select("id, payload, status, result_note, created_at")
    .eq("kind", "job_link")
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((r) => ({
    id: r.id,
    url: String((r.payload as { url?: string })?.url ?? ""),
    status: r.status,
    note: r.result_note,
    createdAt: r.created_at,
  }));
}

export async function addJobLink(url: unknown): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  const parsed = JobUrl.safeParse(url);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "That link isn't valid." };
  const link = parsed.data as string;
  const key = linkKey(link);
  const supabase = await createClient();

  const { data: queued, error: qErr } = await supabase
    .from("queue_items")
    .select("payload")
    .eq("kind", "job_link")
    .in("status", ["open", "claimed"]);
  if (qErr) return { error: "Couldn't check your queue. Try again." };
  if ((queued ?? []).some((q) => linkKey(String((q.payload as { url?: string })?.url ?? "")) === key)) {
    return { error: "That link is already waiting for your AI." };
  }

  const leads = await fetchAll<{ apply_url: string | null; source_url: string | null }>((from, to) =>
    supabase.from("leads").select("apply_url, source_url").range(from, to),
  );
  if (leads.some((l) => (l.apply_url && linkKey(l.apply_url) === key) || (l.source_url && linkKey(l.source_url) === key))) {
    return { error: "You already have a lead with that link." };
  }

  const { error } = await supabase.from("queue_items").insert({ user_id: user.id, kind: "job_link", payload: { url: link } });
  if (error) return { error: "Couldn't save the link. Try again." };
  revalidatePath("/leads");
  return {};
}

/** Takes a link off the queue if the AI hasn't picked it up yet. */
export async function cancelJobLink(id: unknown): Promise<{ error?: string }> {
  await getCurrentUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { error: "Bad link id." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("queue_items")
    .update({ status: "cancelled", done_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("kind", "job_link")
    .eq("status", "open")
    .select("id");
  if (error || !data?.length) return { error: "Couldn't remove it (your AI may have picked it up already)." };
  return {};
}

/** Runs the app's own job-source check now, for the signed-in user only. */
export async function checkSourcesNow(): Promise<{ error?: string; added?: number; message?: string }> {
  const user = await getCurrentUser();
  const supabase = await createClient();
  // Light guard against double clicks: one check every 2 minutes.
  const { data: recent } = await supabase
    .from("runs")
    .select("id")
    .eq("type", "fetch")
    .gte("created_at", new Date(Date.now() - 2 * 60_000).toISOString())
    .limit(1);
  if (recent?.length) return { error: "Checked less than 2 minutes ago. Give it a moment." };
  try {
    const res = await fetchSources(db(), { now: new Date(), log: () => {}, userId: user.id });
    if (!res.users) return { message: "None of your switched-on searches use the SimplifyJobs list or company job boards." };
    const added = res.postingsAdded ?? 0;
    return {
      added,
      message:
        `${added} new posting${added === 1 ? "" : "s"} saved for your AI to judge on its next job search.` +
        (res.sourceErrors ? ` ${res.sourceErrors} source${res.sourceErrors === 1 ? "" : "s"} failed; see Runs.` : ""),
    };
  } catch {
    return { error: "The check failed. Try again later." };
  }
}
