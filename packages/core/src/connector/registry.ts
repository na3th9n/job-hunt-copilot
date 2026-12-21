import type postgres from "postgres";
import { z } from "zod";
import { runAsUser } from "./db";
import { coreTools } from "./tools/core";
import { jobsTools } from "./tools/jobs";
import { outreachTools } from "./tools/outreach";
import { postingsTools } from "./tools/postings";
import { trackingTools } from "./tools/tracking";
import { ToolError, type Channel, type ToolDef } from "./types";

export const TOOLS: ToolDef[] = [...coreTools, ...jobsTools, ...postingsTools, ...trackingTools, ...outreachTools];

export const findTool = (name: string) => TOOLS.find((t) => t.name === name);

export type CallResult = { ok: true; result: unknown } | { ok: false; error: string };

function describeZodError(e: z.ZodError) {
  return e.issues
    .slice(0, 5)
    .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
    .join("; ");
}

/**
 * Checks the input and runs one tool as the given user (RLS applies). Never
 * throws: errors come back as { ok: false, error } with a reason the AI can act on.
 */
export async function callTool(sql: postgres.Sql, userId: string, channel: Channel, name: string, rawInput: unknown): Promise<CallResult> {
  const tool = findTool(name);
  if (!tool) return { ok: false, error: `Unknown tool "${name}".` };
  const parsed = tool.input.safeParse(rawInput ?? {});
  if (!parsed.success) return { ok: false, error: `Invalid input for ${name}: ${describeZodError(parsed.error)}` };
  try {
    const result = await runAsUser(sql, userId, (tx) => tool.handler({ tx, userId, channel, now: new Date() }, parsed.data));
    return { ok: true, result };
  } catch (e) {
    if (e instanceof ToolError) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: describeZodError(e) };
    console.error(`[connector] ${name} failed`, e);
    return { ok: false, error: `${name} failed. Try again later.` };
  }
}

/** A results file / import-link batch: [{ tool, input }, ...]. */
export const CallBatch = z.object({
  calls: z.array(z.object({ tool: z.string().min(1).max(60), input: z.unknown().optional() })).min(1).max(200),
});

/** Runs calls in order; a later call can use "$run" to refer to the runId from a start_run call in the same batch. */
export async function callBatch(sql: postgres.Sql, userId: string, channel: Channel, calls: z.infer<typeof CallBatch>["calls"]) {
  const results: Array<{ tool: string } & CallResult> = [];
  let runId: string | null = null;
  for (const c of calls) {
    const input = runId ? JSON.parse(JSON.stringify(c.input ?? {}).replaceAll('"$run"', JSON.stringify(runId))) : c.input;
    const r = await callTool(sql, userId, channel, c.tool, input);
    if (r.ok && c.tool === "start_run") runId = (r.result as { runId: string }).runId;
    results.push({ tool: c.tool, ...r });
  }
  return results;
}
