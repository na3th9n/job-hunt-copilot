/**
 * The import link (D16): any AI or script can POST results here with an
 * import key. Body: { "calls": [ { "tool": "save_leads", "input": { ... } } ] }.
 * GET lists the tools and their input formats.
 */
import { CallBatch, TOOLS, callBatch, keyFromHeaders, verifyImportKey } from "@jhc/core/connector";
import { z } from "zod";
import { db } from "@/lib/db";

export const maxDuration = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function GET() {
  return json({
    about: "Job Hunt Copilot import link. POST { calls: [{ tool, input }] } with Authorization: Bearer <import key>. There is no tool that sends or applies to anything.",
    tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, readOnly: !!t.readOnly, input: z.toJSONSchema(t.input, { unrepresentable: "any" }) })),
  });
}

export async function POST(req: Request) {
  const sql = db();
  const userId = await verifyImportKey(sql, keyFromHeaders(req.headers));
  if (!userId) return json({ error: "Missing, wrong or revoked import key. Create one in Settings → Connect your AI." }, 401);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 2_000_000) return json({ error: "Too big: send at most 2 MB per request." }, 413);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "The body must be JSON." }, 400);
  }
  // Also accept a single call: { tool, input }.
  const shaped = body && typeof body === "object" && "tool" in body ? { calls: [body] } : body;
  const parsed = CallBatch.safeParse(shaped);
  if (!parsed.success) return json({ error: 'Send { "calls": [ { "tool": "...", "input": { ... } } ] } (1–200 calls).' }, 400);
  const results = await callBatch(sql, userId, "link", parsed.data.calls);
  return json({ results }, results.every((r) => r.ok) ? 200 : 207);
}
