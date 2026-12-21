"use server";
import { CallBatch, callBatch } from "@jhc/core/connector";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

const MAX_BYTES = 2_000_000;

export type UploadCallResult = { tool: string; ok: boolean; summary: string; details?: string[] };
export type UploadResult = { ok: true; results: UploadCallResult[] } | { ok: false; error: string };

type SaveLeadsResult = { added: number; duplicates: number; rejected: number; results: Array<{ index: number; company: string | null; role: string | null; status: string; reason: string }> };

function summarize(tool: string, result: unknown): Pick<UploadCallResult, "summary" | "details"> {
  const r = (result ?? {}) as Record<string, unknown>;
  if (tool === "save_leads" && typeof r.added === "number") {
    const s = r as unknown as SaveLeadsResult;
    return {
      summary: `${s.added} added, ${s.duplicates} already saved, ${s.rejected} rejected`,
      details: s.results.filter((x) => x.status !== "added").map((x) => `#${x.index + 1} ${[x.company, x.role].filter(Boolean).join(" – ") || "lead"}: ${x.status}. ${x.reason}`),
    };
  }
  if (tool === "log_filtered_out" && typeof r.logged === "number") return { summary: `${r.logged} filtered-out postings logged` };
  if (tool === "start_run" && typeof r.runId === "string") return { summary: "Run started" };
  if (tool === "finish_run") return { summary: "Run finished" };
  const text = JSON.stringify(result);
  return { summary: text.length > 300 ? `${text.slice(0, 300)}…` : text };
}

/**
 * Runs a results file from the user's AI: { "calls": [ { "tool", "input" } ] },
 * exactly like the import link, as the signed-in user (RLS applies).
 */
export async function uploadResults(text: string): Promise<UploadResult> {
  const user = await getCurrentUser();
  if (text.length > MAX_BYTES) return { ok: false, error: "That file is too big (2 MB max). Ask your AI to split it." };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, error: "That isn't valid JSON. The file should look like { \"calls\": [ { \"tool\": \"save_leads\", \"input\": { … } } ] }." };
  }
  // Also accept a bare list of calls, or one call.
  const shaped = Array.isArray(body) ? { calls: body } : body && typeof body === "object" && "tool" in body ? { calls: [body] } : body;
  const parsed = CallBatch.safeParse(shaped);
  if (!parsed.success) return { ok: false, error: 'The file should look like { "calls": [ { "tool": "…", "input": { … } } ] } with 1–200 calls.' };
  const results = await callBatch(db(), user.id, "upload", parsed.data.calls);
  revalidatePath("/leads");
  revalidatePath("/runs");
  return {
    ok: true,
    results: results.map((r) => (r.ok ? { tool: r.tool, ok: true, ...summarize(r.tool, r.result) } : { tool: r.tool, ok: false, summary: r.error })),
  };
}
