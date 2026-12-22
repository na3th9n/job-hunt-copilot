/**
 * Postings the app fetched itself (D19): the user's AI takes the new ones,
 * judges them (adding good ones with its lead tools) and marks them judged.
 * Tool names are used by the Job search prompt; keep them stable.
 */
import { z } from "zod";
import { bumpRunCounts } from "../runs";
import { defineTool, type ToolDef } from "../types";

export const postingsTools: ToolDef[] = [
  defineTool({
    name: "get_new_postings",
    title: "Get new job postings",
    description:
      "Returns job postings the app found on SimplifyJobs and company job boards that you haven't judged yet, newest first. " +
      "Pass a searchId to get only the postings found for that search. " +
      "Each one is handed out once (postings handed out over 2 days ago and never judged come back). " +
      "Judge each against the profile and search settings, add good ones as leads, then call mark_postings_judged with all their ids.",
    input: z.object({
      /** Only postings that passed this search's quick filter. */
      searchId: z.uuid().optional(),
      limit: z.number().int().min(1).max(100).default(50),
    }),
    async handler({ tx, userId }, { searchId, limit }) {
      const forSearch = searchId ? tx`and details->'searchIds' ? ${searchId}` : tx``;
      // A materialized CTE: a LIMIT sub-select inside "where id in (...)" can be re-run and hand out more than the limit.
      const rows = await tx`
        with picked as materialized (
          select id from public.postings
          where user_id = ${userId}
            and (status = 'new' or (status = 'handed_out' and handed_out_at < now() - interval '2 days')) ${forSearch}
          order by posted_at desc nulls last, created_at desc
          limit ${limit}
          for update skip locked)
        update public.postings p set status = 'handed_out', handed_out_at = now()
        from picked where p.id = picked.id
        returning p.id, p.source, p.company_name, p.title, p.location, p.url, p.posted_at, p.details, p.created_at`;
      rows.sort(
        (a, b) =>
          ((b.posted_at as Date | null)?.getTime() ?? -Infinity) - ((a.posted_at as Date | null)?.getTime() ?? -Infinity) ||
          (b.created_at as Date).getTime() - (a.created_at as Date).getTime(),
      );
      const [{ n }] = (await tx`
        select count(*)::int as n from public.postings
        where user_id = ${userId} and (status = 'new' or (status = 'handed_out' and handed_out_at < now() - interval '2 days')) ${forSearch}`) as unknown as [
        { n: number },
      ];
      return {
        postings: rows.map((r) => {
          const { searchIds, ...details } = (r.details ?? {}) as Record<string, unknown>;
          return {
            id: r.id,
            source: r.source,
            company: r.company_name,
            title: r.title,
            location: r.location,
            url: r.url,
            postedAt: r.posted_at ? (r.posted_at as Date).toISOString().slice(0, 10) : null,
            searchIds: searchIds ?? [],
            details,
          };
        }),
        remaining: n,
      };
    },
  }),
  defineTool({
    name: "mark_postings_judged",
    title: "Mark postings judged",
    description:
      "Marks postings from get_new_postings as judged, so they aren't handed out again. Put every posting you judged in ids, " +
      "and the ones you saved as leads also in keptIds.",
    input: z.object({
      ids: z.array(z.uuid()).min(1).max(500),
      keptIds: z.array(z.uuid()).max(500).default([]),
      runId: z.uuid().optional(),
    }),
    async handler({ tx, userId }, { ids, keptIds, runId }) {
      const all = [...new Set([...ids, ...keptIds])];
      const res = await tx`
        update public.postings
        set status = 'judged', details = details || jsonb_build_object('kept', id = any(${keptIds}::uuid[]))
        where user_id = ${userId} and id = any(${all}::uuid[]) and status <> 'judged'
        returning id, (details->>'kept')::boolean as kept`;
      const kept = res.filter((r) => r.kept).length;
      await bumpRunCounts(tx, runId, { postingsJudged: res.length, postingsKept: kept });
      return { ok: true, judged: res.length, kept };
    },
  }),
];
