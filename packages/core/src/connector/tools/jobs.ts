/**
 * Job search tools (M4): the user's AI reads what is already tracked, sends
 * back the leads it found, and logs the postings it filtered out (with why).
 * The app checks every lead, removes duplicates and works out the score.
 */
import { SCORE_FACTORS, SearchSettings, type ScoreFactor } from "@jhc/shared";
import { z } from "zod";
import { dedupeKey, normalize } from "../../import/parse";
import { computeScore, type Bands, type Weights } from "../../scoring";
import { bumpRunCounts } from "../runs";
import { ToolError, defineTool, type ToolContext } from "../types";

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((s) => /^https?:\/\/[^\s]+$/i.test(s), "Must be an http(s) link");

const short = (max: number) => z.string().trim().max(max);

/** Sources the AI may name (everything except "import", which is the Sheet importer's). */
export const LEAD_SOURCES = ["simplify", "ats", "yc", "csjobs", "web", "extension", "manual"] as const;

const Factors = z
  .object(Object.fromEntries(SCORE_FACTORS.map((f) => [f, z.number().min(0).max(1).optional()])) as Record<ScoreFactor, z.ZodOptional<z.ZodNumber>>)
  .strict();

/** A date (YYYY-MM-DD) or a full ISO timestamp, not in the future by more than a day. */
const PostedAt = z
  .string()
  .trim()
  .refine((s) => /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(s) && !Number.isNaN(Date.parse(s)), "Use YYYY-MM-DD")
  .refine((s) => Date.parse(s) <= Date.now() + 86_400_000, "Can't be in the future");

export const LeadInput = z
  .object({
    company: z.string().trim().min(1).max(200),
    role: z.string().trim().min(1).max(200),
    location: short(200).nullish(),
    remote: z.enum(["onsite", "hybrid", "remote", "unknown"]).default("unknown"),
    track: short(80).nullish(),
    postedAt: PostedAt.nullish(),
    source: z.enum(LEAD_SOURCES),
    sourceUrl: httpUrl.nullish(),
    applyUrl: httpUrl,
    visaNote: short(300).nullish(),
    experienceReq: short(200).nullish(),
    compRange: short(100).nullish(),
    notes: z
      .object({ what: short(400).optional(), size: short(400).optional(), outreach: short(400).optional(), caveats: short(400).optional() })
      .strict()
      .default({}),
    why: z.string().trim().min(1).max(200),
    factors: Factors.default({}),
    searchId: z.uuid().optional(),
    runId: z.uuid().optional(),
    verifiedLive: z.boolean(),
  })
  .strict();
export type LeadInput = z.infer<typeof LeadInput>;

/** JSON Schema of one lead, shown in the tool's input format (each lead is checked on its own). */
const leadJsonSchema = z.toJSONSchema(LeadInput, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;

export const FilteredItem = z
  .object({
    source: z.string().trim().min(1).max(40),
    company: short(200).nullish(),
    role: short(200).nullish(),
    url: httpUrl.nullish(),
    reason: z.string().trim().min(1).max(200),
    runId: z.uuid().optional(),
  })
  .strict();

type LeadResult = { index: number; company: string | null; role: string | null; status: "added" | "duplicate" | "rejected"; reason: string; leadId?: string; score?: number; band?: number };

const STATUS_WORD: Record<string, string> = {
  not_applied: "Not applied",
  applied: "Applied",
  skipped: "Skipped",
  closed: "Closed",
  expired: "Expired",
  pending: "On hold",
};

function describeIssues(e: z.ZodError) {
  return e.issues
    .slice(0, 4)
    .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
    .join("; ");
}

async function checkRun(tx: ToolContext["tx"], runId: string | undefined) {
  if (!runId) return;
  const [run] = await tx`select id from public.runs where id = ${runId}`;
  if (!run) throw new ToolError(`Run ${runId} not found. Call start_run first and use the runId it returns.`);
}

type ScoringSettings = { weights: Weights; bands: Bands; excluded: Set<string> };

export const jobsTools = [
  defineTool({
    name: "get_known_leads",
    title: "Get leads I already track",
    description:
      "Returns a compact list of every lead (any status, including Skipped, Closed and On hold) and every application the user already has: company, role, location, status and link. Skip any posting that matches one of these.",
    readOnly: true,
    input: z.object({ limit: z.number().int().min(1).max(5000).default(3000) }),
    async handler({ tx }, { limit }) {
      const leads = await tx`
        select company_name, role_title, location, status, coalesce(apply_url, source_url) as url
        from public.leads order by created_at desc limit ${limit}`;
      const apps = await tx`
        select company_name, position, status, date_applied from public.applications order by created_at desc limit ${limit}`;
      return {
        leads: leads.map((l) => ({ company: l.company_name, role: l.role_title, location: l.location, status: STATUS_WORD[l.status as string] ?? l.status, url: l.url })),
        applications: apps.map((a) => ({ company: a.company_name, role: a.position, status: a.status, applied: a.date_applied })),
      };
    },
  }),

  defineTool({
    name: "save_leads",
    title: "Save leads",
    description:
      "Saves up to 50 leads you found. Each lead is checked on its own; the result says for each one whether it was added, was already saved (duplicate), or was rejected and why. The app works out the score and band (1–3) from the factors you report. It never changes a lead's status.",
    input: z.object({
      leads: z
        .array(z.unknown().meta(leadJsonSchema))
        .min(1)
        .max(50, "Send at most 50 leads per call"),
      runId: z.uuid().optional(),
      searchId: z.uuid().optional(),
    }),
    async handler({ tx, userId, now }, input) {
      await checkRun(tx, input.runId);

      // Scoring settings per search (cached), plus the profile's excluded companies.
      const [profile] = await tx`select excluded_companies from public.profiles`;
      const profileExcluded = ((profile?.excluded_companies as string[] | null) ?? []).map(normalize);
      const runSearch = new Map<string, string | null>();
      const settingsCache = new Map<string, ScoringSettings>();
      async function settingsFor(searchId: string | null): Promise<ScoringSettings> {
        const key = searchId ?? "";
        if (settingsCache.has(key)) return settingsCache.get(key)!;
        let s = SearchSettings.parse({});
        if (searchId) {
          const [row] = await tx`select settings from public.search_configs where id = ${searchId}`;
          if (!row) throw new ToolError(`Search ${searchId} not found. Use an id from get_search_settings.`);
          const parsed = SearchSettings.safeParse(row.settings ?? {});
          if (parsed.success) s = parsed.data;
        }
        const out = { weights: s.weights, bands: s.bands, excluded: new Set([...profileExcluded, ...(searchId ? s.excludedCompanies.map(normalize) : [])].filter(Boolean)) };
        settingsCache.set(key, out);
        return out;
      }
      async function searchOfRun(runId: string | undefined) {
        if (!runId) return null;
        if (!runSearch.has(runId)) {
          const [r] = await tx`select search_config_id from public.runs where id = ${runId}`;
          if (!r) throw new ToolError(`Run ${runId} not found.`);
          runSearch.set(runId, (r.search_config_id as string | null) ?? null);
        }
        return runSearch.get(runId)!;
      }

      // Applications the user already has (company + role), to skip those too.
      const appRows = await tx`select company_name, position from public.applications`;
      const applied = new Set(appRows.map((a) => `${normalize(a.company_name)}|${normalize(a.position)}`));

      const results: LeadResult[] = [];
      const seen = new Set<string>();
      const countsByRun = new Map<string, { leadsAdded: number; duplicates: number; rejected: number }>();
      const bump = (runId: string | undefined, k: "leadsAdded" | "duplicates" | "rejected") => {
        if (!runId) return;
        const c = countsByRun.get(runId) ?? { leadsAdded: 0, duplicates: 0, rejected: 0 };
        c[k]++;
        countsByRun.set(runId, c);
      };

      for (const [index, raw] of input.leads.entries()) {
        const rawObj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        const label = { company: typeof rawObj.company === "string" ? rawObj.company : null, role: typeof rawObj.role === "string" ? rawObj.role : null };
        const parsed = LeadInput.safeParse(raw);
        if (!parsed.success) {
          const runId = typeof rawObj.runId === "string" && z.uuid().safeParse(rawObj.runId).success ? rawObj.runId : input.runId;
          results.push({ index, ...label, status: "rejected", reason: describeIssues(parsed.error) });
          bump(runId, "rejected");
          continue;
        }
        const l = parsed.data;
        const runId = l.runId ?? input.runId;
        let searchId: string | null;
        let settings: ScoringSettings;
        try {
          if (l.runId && l.runId !== input.runId) await checkRun(tx, l.runId);
          searchId = l.searchId ?? input.searchId ?? (await searchOfRun(runId));
          settings = await settingsFor(searchId);
        } catch (e) {
          // A bad run or search id on one lead must not drop the rest of the batch.
          if (!(e instanceof ToolError)) throw e;
          results.push({ index, ...label, status: "rejected", reason: e.message });
          bump(input.runId, "rejected");
          continue;
        }

        if (settings.excluded.has(normalize(l.company))) {
          results.push({ index, ...label, status: "rejected", reason: `${l.company} is on the user's excluded companies list.` });
          bump(runId, "rejected");
          continue;
        }

        const key = dedupeKey(l.company, l.role, l.location ?? null);
        if (seen.has(key)) {
          results.push({ index, ...label, status: "duplicate", reason: "Repeats an earlier lead in this batch." });
          bump(runId, "duplicates");
          continue;
        }
        seen.add(key);

        if (applied.has(`${normalize(l.company)}|${normalize(l.role)}`)) {
          results.push({ index, ...label, status: "duplicate", reason: "The user already applied (it's in Applications)." });
          bump(runId, "duplicates");
          continue;
        }

        const postedAt = l.postedAt ? new Date(l.postedAt) : null;
        const breakdown = computeScore({ factors: l.factors, weights: settings.weights, bands: settings.bands, postedAt, now });
        const notes = Object.fromEntries(Object.entries(l.notes).filter(([, v]) => v));
        const verifiedAt = l.verifiedLive ? now : null;

        const [existing] = await tx`
          select id, status, posted_at, why, notes, score_factors from public.leads where dedupe_key = ${key}`;
        if (existing) {
          const oldPosted = existing.posted_at ? new Date(existing.posted_at as string) : null;
          const newer = !!postedAt && (!oldPosted || postedAt.getTime() > oldPosted.getTime());
          const hadFactors = Object.keys((existing.score_factors as object) ?? {}).length > 0;
          const gaps = !existing.why || (!hadFactors && Object.keys(l.factors).length > 0);
          let what = "nothing changed";
          if (newer) {
            // Newer posting: refresh its facts. Never the status, the run that found it, or its key.
            await tx`
              update public.leads set
                remote_type = case when ${l.remote} = 'unknown' then remote_type else ${l.remote}::public.remote_type end,
                track = coalesce(${l.track ?? null}, track),
                posted_at = ${postedAt}, source_url = coalesce(${l.sourceUrl ?? null}, source_url),
                apply_url = ${l.applyUrl}, visa_note = coalesce(${l.visaNote ?? null}, visa_note),
                experience_req = coalesce(${l.experienceReq ?? null}, experience_req), comp_range = coalesce(${l.compRange ?? null}, comp_range),
                notes = ${Object.keys(notes).length ? tx`${tx.json(notes)}` : tx`notes`},
                why = ${l.why}, score_factors = ${tx.json(l.factors)}, score = ${breakdown.score},
                score_breakdown = ${tx.json(breakdown as never)}, priority_band = ${breakdown.band},
                verified_live_at = coalesce(${verifiedAt}, verified_live_at)
              where id = ${existing.id}`;
            what = "updated with the newer posting details";
          } else if (gaps) {
            // Older or same-age copy: only fill in what's missing (why, score, notes), keep its link and dates.
            await tx`
              update public.leads set
                notes = case when notes = '{}'::jsonb then ${tx.json(notes)} else notes end,
                why = coalesce(why, ${l.why}), score_factors = ${tx.json(l.factors)}, score = ${breakdown.score},
                score_breakdown = ${tx.json(breakdown as never)}, priority_band = ${breakdown.band},
                verified_live_at = coalesce(${verifiedAt}, verified_live_at)
              where id = ${existing.id}`;
            what = "filled in the missing score and notes";
          } else if (verifiedAt) {
            await tx`update public.leads set verified_live_at = ${verifiedAt} where id = ${existing.id}`;
            what = "marked as checked live today";
          }
          results.push({
            index,
            ...label,
            status: "duplicate",
            reason: `Already saved (status: ${STATUS_WORD[existing.status as string] ?? existing.status}); ${what}. Its status was not changed.`,
            leadId: existing.id as string,
          });
          bump(runId, "duplicates");
          continue;
        }

        const [row] = await tx`
          insert into public.leads (
            user_id, company_name, role_title, location, remote_type, track, posted_at, source, source_url, apply_url,
            visa_note, experience_req, comp_range, notes, why, score_factors, score, score_breakdown, priority_band,
            status, dedupe_key, run_id, search_config_id, verified_live_at)
          values (
            ${userId}, ${l.company}, ${l.role}, ${l.location ?? null}, ${l.remote}, ${l.track ?? null}, ${postedAt}, ${l.source},
            ${l.sourceUrl ?? null}, ${l.applyUrl}, ${l.visaNote ?? null}, ${l.experienceReq ?? null}, ${l.compRange ?? null},
            ${tx.json(notes)}, ${l.why}, ${tx.json(l.factors)}, ${breakdown.score}, ${tx.json(breakdown as never)}, ${breakdown.band},
            'not_applied', ${key}, ${runId ?? null}, ${searchId}, ${verifiedAt})
          on conflict (user_id, dedupe_key) do nothing
          returning id`;
        if (!row) {
          // Another call saved the same lead a moment ago.
          results.push({ index, ...label, status: "duplicate", reason: "Already saved by another call a moment ago." });
          bump(runId, "duplicates");
          continue;
        }
        results.push({
          index,
          ...label,
          status: "added",
          reason: `Score ${breakdown.score}, band ${breakdown.band}${breakdown.missing.length ? ` (${breakdown.missing.join(", ")} not given, counted as 0.5)` : ""}.`,
          leadId: row!.id as string,
          score: breakdown.score,
          band: breakdown.band,
        });
        bump(runId, "leadsAdded");
      }

      for (const [runId, c] of countsByRun) await bumpRunCounts(tx, runId, c);
      const count = (s: LeadResult["status"]) => results.filter((r) => r.status === s).length;
      return { added: count("added"), duplicates: count("duplicate"), rejected: count("rejected"), results };
    },
  }),

  defineTool({
    name: "log_filtered_out",
    title: "Log filtered-out postings",
    description:
      "Records postings you looked at and skipped, each with a short reason (for example 'Needs 3+ years', 'Defense company', 'Internship', 'Outside the user's locations'), so the user can see if a filter is too strict. Up to 200 per call.",
    input: z.object({
      items: z.array(FilteredItem).min(1).max(200),
      runId: z.uuid().optional(),
    }),
    async handler({ tx, userId }, { items, runId }) {
      const runIds = [...new Set([runId, ...items.map((i) => i.runId)].filter(Boolean) as string[])];
      for (const id of runIds) await checkRun(tx, id);
      // Each posting + reason is kept once: the newest log replaces an older identical one (no AI involved).
      const keyOf = (c: string | null | undefined, r: string | null | undefined, why: string) => dedupeKey(c, r, why);
      const unique = new Map<string, (typeof items)[number]>();
      for (const i of items) unique.set(keyOf(i.company, i.role, i.reason), i);
      const existing = await tx`select id, company, role, reason from public.filtered_out`;
      const stale = existing.filter((e) => unique.has(keyOf(e.company as string | null, e.role as string | null, e.reason as string))).map((e) => e.id as string);
      if (stale.length) await tx`delete from public.filtered_out where id = any(${stale}::uuid[])`;
      const rows = [...unique.values()].map((i) => ({
        user_id: userId,
        run_id: i.runId ?? runId ?? null,
        source: i.source,
        company: i.company ?? null,
        role: i.role ?? null,
        url: i.url ?? null,
        reason: i.reason,
      }));
      await tx`insert into public.filtered_out ${tx(rows, "user_id", "run_id", "source", "company", "role", "url", "reason")}`;
      const perRun = new Map<string, number>();
      for (const r of rows) if (r.run_id) perRun.set(r.run_id, (perRun.get(r.run_id) ?? 0) + 1);
      for (const [id, n] of perRun) await bumpRunCounts(tx, id, { filteredOut: n });
      return { logged: rows.length };
    },
  }),
];
