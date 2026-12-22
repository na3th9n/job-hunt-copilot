/**
 * Tools every prompt uses: read the profile and search settings, record a run
 * and its progress, and read / finish queued work.
 */
import { SearchSettings } from "@jhc/shared";
import { z } from "zod";
import { bumpRunCounts } from "../runs";
import { ToolError, defineTool } from "../types";

const RunKind = z.enum(["job_search", "tracking", "outreach", "daily"]);

export const coreTools = [
  defineTool({
    name: "get_profile",
    title: "Get my profile",
    description: "Returns the user's profile: school, grad date, work authorization, ranked tracks and locations, strengths, stack, proof points, exclusions, minimum pay and outreach style.",
    readOnly: true,
    input: z.object({}),
    async handler({ tx }) {
      const [p] = await tx`select * from public.profiles`;
      const tracks = await tx`select label from public.tracks order by rank`;
      if (!p) return { profile: null, note: "No profile yet. Ask the user to fill in Settings → Profile." };
      return {
        profile: {
          name: p.name,
          school: p.school,
          gradDate: p.grad_date,
          workAuthorization: p.visa_notes,
          tracks: tracks.map((t) => t.label as string),
          strengths: p.strengths,
          stack: p.stack,
          proofPoints: p.proof_points,
          targetLocations: p.target_locations,
          excludedIndustries: p.excluded_industries,
          excludedCompanies: p.excluded_companies,
          minComp: p.min_comp,
          startDate: p.start_date_constraints,
          outreachStyle: (p.outreach_strategy as { style?: string })?.style ?? null,
        },
      };
    },
  }),
  defineTool({
    name: "get_search_settings",
    title: "Get my search settings",
    description: "Returns the user's searches that are switched on, with all settings (tracks, keywords, seniority, locations, sources, exclusions, score weights, custom instructions). Pass an id to get one search, even if it's switched off.",
    readOnly: true,
    input: z.object({ searchId: z.uuid().optional() }),
    async handler({ tx }, { searchId }) {
      const rows = searchId
        ? await tx`select id, name, settings, enabled, version from public.search_configs where id = ${searchId}`
        : await tx`select id, name, settings, enabled, version from public.search_configs where enabled order by created_at`;
      return {
        searches: rows.map((r) => {
          const parsed = SearchSettings.safeParse(r.settings ?? {});
          return { id: r.id, name: r.name, version: r.version, enabled: r.enabled, settings: parsed.success ? parsed.data : SearchSettings.parse({}) };
        }),
      };
    },
  }),
  defineTool({
    name: "start_run",
    title: "Start a run",
    description: "Call first. Records a run so the user can watch progress on the Runs page. Returns a runId to pass to the other tools.",
    input: z.object({ kind: RunKind, searchId: z.uuid().optional() }),
    async handler({ tx, userId, channel }, { kind, searchId }) {
      const type = kind === "daily" ? "daily" : kind;
      const [run] = await tx`
        insert into public.runs (user_id, type, status, started_at, channel, search_config_id, last_activity_at, steps)
        values (${userId}, ${type}, 'running', now(), ${channel}, ${searchId ?? null}, now(), '[]'::jsonb)
        returning id`;
      return { runId: run!.id as string };
    },
  }),
  defineTool({
    name: "log_progress",
    title: "Log run progress",
    description: "Adds or updates a step on the run's progress list (for example 'Search SimplifyJobs' → done).",
    input: z.object({
      runId: z.uuid(),
      step: z.string().trim().min(1).max(120),
      status: z.enum(["running", "done", "failed"]),
    }),
    async handler({ tx }, { runId, step, status }) {
      const [run] = await tx`select steps from public.runs where id = ${runId}`;
      if (!run) throw new ToolError("Run not found.");
      const steps = (run.steps as Array<{ name: string; status: string; at: string | null }>).filter((s) => s.name !== step);
      steps.push({ name: step, status, at: new Date().toISOString() });
      await tx`update public.runs set steps = ${tx.json(steps.slice(-50))}, last_activity_at = now() where id = ${runId}`;
      return { ok: true };
    },
  }),
  defineTool({
    name: "finish_run",
    title: "Finish a run",
    description: "Call last. Marks the run finished with a one-paragraph summary of what was done.",
    input: z.object({
      runId: z.uuid(),
      status: z.enum(["succeeded", "failed"]).default("succeeded"),
      summary: z.string().trim().max(2000),
      error: z.string().trim().max(1000).optional(),
    }),
    async handler({ tx }, { runId, status, summary, error }) {
      const errors = error ? tx.json([{ step: null, message: error }]) : tx.json([]);
      const res = await tx`
        update public.runs set status = ${status}, summary = ${summary}, finished_at = now(), last_activity_at = now(), errors = ${errors}
        where id = ${runId} and status = 'running' returning counts, type`;
      if (!res.length) throw new ToolError("Run not found or already finished.");
      // A finished daily run triggers the user's own digest email (callTool, after commit).
      return { ok: true, counts: res[0]!.counts, ...(res[0]!.type === "daily" ? { dailyRunFinished: true } : {}) };
    },
  }),
  defineTool({
    name: "get_queue",
    title: "Get queued work",
    description: "Returns work the user queued for you: pasted job links to fill in (job_link), leads to draft outreach for (outreach), companies to research (research_company). Each item is handed out once; finish each with finish_queue_item.",
    input: z.object({
      kinds: z.array(z.enum(["job_link", "outreach", "research_company"])).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    async handler({ tx }, { kinds, limit }) {
      const kindList = kinds ?? ["job_link", "outreach", "research_company"];
      // Open items, plus items handed out over a day ago and never finished (a run that died).
      // A materialized CTE: a LIMIT sub-select inside "where id in (...)" can be re-run and hand out more than the limit.
      const items = await tx`
        with picked as materialized (
          select id from public.queue_items
          where kind = any(${kindList}::public.queue_kind[])
            and (status = 'open' or (status = 'claimed' and claimed_at < now() - interval '1 day'))
          order by created_at limit ${limit}
          for update skip locked)
        update public.queue_items q set status = 'claimed', claimed_at = now()
        from picked where q.id = picked.id
        returning q.id, q.kind, q.payload, q.lead_id, q.created_at`;
      items.sort((x, y) => (x.created_at as Date).getTime() - (y.created_at as Date).getTime());
      const leadIds = items.map((i) => i.lead_id).filter(Boolean) as string[];
      const leads = leadIds.length
        ? await tx`select id, company_name, role_title, location, apply_url, source_url, notes, why from public.leads where id = any(${leadIds}::uuid[])`
        : [];
      const byId = new Map(leads.map((l) => [l.id, l]));
      return {
        items: items.map((i) => ({
          id: i.id,
          kind: i.kind,
          payload: i.payload,
          lead: i.lead_id ? (byId.get(i.lead_id) ?? null) : null,
          queuedAt: i.created_at,
        })),
      };
    },
  }),
  defineTool({
    name: "finish_queue_item",
    title: "Finish a queued item",
    description: "Marks a queued item done (or failed, with a short reason the user will see).",
    input: z.object({
      id: z.uuid(),
      status: z.enum(["done", "failed"]),
      note: z.string().trim().max(500).optional(),
      runId: z.uuid().optional(),
    }),
    async handler({ tx }, { id, status, note, runId }) {
      const res = await tx`update public.queue_items set status = ${status}, result_note = ${note ?? null}, done_at = now() where id = ${id} returning id`;
      if (!res.length) throw new ToolError("Queue item not found.");
      await bumpRunCounts(tx, runId, { queueDone: 1 });
      return { ok: true };
    },
  }),
];
