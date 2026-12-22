/**
 * The app's own job-source fetch (D19, spec §3.2 step 2): no AI, no sign-in.
 * For every allowed user with switched-on searches that use SimplifyJobs or
 * company job boards, fetch the postings, drop the obvious misfits with the
 * search's own settings, skip what's already a lead (or already applied to),
 * and save the rest as "new" postings for the user's AI to judge later
 * (get_new_postings). Each source is fetched once per run and shared; one
 * failing source never stops the others. Runs as the database owner, so
 * every query filters by user_id itself.
 */
import { SearchSettings } from "@jhc/shared";
import type postgres from "postgres";
import { dedupeKey, normalize } from "../import/parse";
import {
  fetchAtsBoard,
  fetchSimplify,
  prefilter,
  type DropReason,
  type FetchFn,
  type SourcePosting,
} from "../sources";
import type { MaintenanceStep } from "./types";

/** At most this many new postings per user per day. */
export const DAILY_POSTING_CAP = 300;

type FetchOpts = Parameters<MaintenanceStep>[1] & {
  /** For tests: replaces the global fetch. */
  fetchImpl?: FetchFn;
  dailyCap?: number;
};

type Step = { name: string; status: "done" | "failed"; at: string };
type Candidate = SourcePosting & { searchIds: string[] };

export const fetchSources: MaintenanceStep = (sql, opts) =>
  fetchSourcesWith(sql, opts);

export async function fetchSourcesWith(
  sql: postgres.Sql,
  opts: FetchOpts,
): Promise<Record<string, number>> {
  const { now, log, userId } = opts;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const cap = opts.dailyCap ?? DAILY_POSTING_CAP;

  const searches = await sql`
    select sc.id, sc.user_id, sc.settings
    from public.search_configs sc
    join auth.users u on u.id = sc.user_id
    join public.allow_list a on a.email = lower(u.email)
    where sc.enabled ${userId ? sql`and sc.user_id = ${userId}` : sql``}
    order by sc.user_id, sc.created_at`;

  const byUser = new Map<
    string,
    Array<{ id: string; settings: SearchSettings }>
  >();
  for (const r of searches) {
    const parsed = SearchSettings.safeParse(r.settings ?? {});
    if (!parsed.success) continue;
    const s = parsed.data;
    if (
      !s.sources.includes("simplify") &&
      !(s.sources.includes("ats") && s.atsBoards.length)
    )
      continue;
    const list = byUser.get(r.user_id as string) ?? [];
    list.push({ id: r.id as string, settings: s });
    byUser.set(r.user_id as string, list);
  }

  // One fetch per source per run, shared across users.
  const cache = new Map<string, Promise<SourcePosting[]>>();
  const load = (key: string): Promise<SourcePosting[]> => {
    let p = cache.get(key);
    if (!p) {
      p =
        key === "simplify"
          ? fetchSimplify(fetchImpl, now)
          : fetchAtsBoard(fetchImpl, key);
      p.catch(() => {}); // handled where it's awaited
      cache.set(key, p);
    }
    return p;
  };

  // Start every source at once (at most 8 at a time) so slow boards don't add up past the cron's time limit.
  const allKeys = [
    ...new Set(
      [...byUser.values()].flatMap((list) =>
        list.flatMap(({ settings: s }) => [
          ...(s.sources.includes("simplify") ? ["simplify"] : []),
          ...(s.sources.includes("ats") ? s.atsBoards : []),
        ]),
      ),
    ),
  ];
  await runPool(allKeys, 8, (k) =>
    load(k).then(
      () => {},
      () => {},
    ),
  );

  const totals: Record<string, number> = {
    users: 0,
    postingsAdded: 0,
    sourceErrors: 0,
  };
  for (const [uid, userSearches] of byUser) {
    try {
      const counts = await fetchForUser(sql, uid, userSearches, load, now, cap);
      totals.users!++;
      totals.postingsAdded! += counts.postingsAdded ?? 0;
      totals.sourceErrors! += counts.sourceErrors ?? 0;
      log(
        `fetch: user ${uid.slice(0, 8)} +${counts.postingsAdded ?? 0} postings`,
      );
    } catch (e) {
      log(`fetch: user ${uid.slice(0, 8)} failed: ${(e as Error).message}`);
      totals.sourceErrors!++;
    }
  }
  return totals;
}

async function fetchForUser(
  sql: postgres.Sql,
  userId: string,
  searches: Array<{ id: string; settings: SearchSettings }>,
  load: (key: string) => Promise<SourcePosting[]>,
  now: Date,
  cap: number,
): Promise<Record<string, number>> {
  // A fetch run still "running" after 15 minutes was cut off (e.g. the function timed out): close it.
  await sql`
    update public.runs set status = 'failed', finished_at = now(), summary = 'The job-source check was cut off before it finished.'
    where user_id = ${userId} and type = 'fetch' and status = 'running' and started_at < ${now}::timestamptz - interval '15 minutes'`;
  const [run] = await sql`
    insert into public.runs (user_id, type, status, started_at, channel, last_activity_at, steps, counts)
    values (${userId}, 'fetch', 'running', ${now}, 'app', ${now}, '[]'::jsonb, '{}'::jsonb)
    returning id`;
  const runId = run!.id as string;
  try {
    return await fillRun(sql, userId, runId, searches, load, now, cap);
  } catch (e) {
    await sql`
      update public.runs set status = 'failed', finished_at = now(), last_activity_at = now(),
        errors = ${sql.json([{ step: null, message: (e as Error).message.slice(0, 300) }])}, summary = 'The job-source check failed.'
      where id = ${runId} and user_id = ${userId}`;
    throw e;
  }
}

async function fillRun(
  sql: postgres.Sql,
  userId: string,
  runId: string,
  searches: Array<{ id: string; settings: SearchSettings }>,
  load: (key: string) => Promise<SourcePosting[]>,
  now: Date,
  cap: number,
): Promise<Record<string, number>> {
  const steps: Step[] = [];
  const errors: Array<{ step: string; message: string }> = [];
  const [profile] =
    await sql`select excluded_companies from public.profiles where user_id = ${userId}`;
  const profileExcluded =
    (profile?.excluded_companies as string[] | undefined) ?? [];

  const counts: Record<string, number> = {
    fetched: 0,
    filteredOut: 0,
    alreadyLeads: 0,
    alreadyApplied: 0,
    postingsAdded: 0,
    postingsUpdated: 0,
    overCap: 0,
    sourceErrors: 0,
  };
  const dropped: Partial<Record<DropReason, number>> = {};
  const candidates = new Map<string, Candidate>();
  const sourceResults = new Map<string, SourcePosting[] | null>();

  for (const search of searches) {
    const s = search.settings;
    const keys = [
      ...(s.sources.includes("simplify") ? ["simplify"] : []),
      ...(s.sources.includes("ats") ? s.atsBoards : []),
    ];
    for (const key of keys) {
      if (!sourceResults.has(key)) {
        const label = key === "simplify" ? "SimplifyJobs list" : key;
        try {
          const rows = await load(key);
          sourceResults.set(key, rows);
          counts.fetched! += rows.length;
          steps.push({
            name: `Fetch ${label} (${rows.length})`,
            status: "done",
            at: new Date().toISOString(),
          });
        } catch (e) {
          sourceResults.set(key, null);
          counts.sourceErrors!++;
          errors.push({
            step: `Fetch ${label}`,
            message: (e as Error).message.slice(0, 300),
          });
          steps.push({
            name: `Fetch ${label}`,
            status: "failed",
            at: new Date().toISOString(),
          });
        }
      }
      for (const p of sourceResults.get(key) ?? []) {
        const reason = prefilter(p, s, {
          now,
          excludedCompanies: profileExcluded,
        });
        const id = `${p.source}\u0000${p.externalId}`;
        if (reason) {
          if (!candidates.has(id)) dropped[reason] = (dropped[reason] ?? 0) + 1;
          continue;
        }
        const c = candidates.get(id);
        if (c) {
          if (!c.searchIds.includes(search.id)) c.searchIds.push(search.id);
        } else candidates.set(id, { ...p, searchIds: [search.id] });
      }
    }
  }
  counts.filteredOut = Object.values(dropped).reduce((a, b) => a + (b ?? 0), 0);

  // Already a lead (same key as leads use: company | role | location), or the same apply link.
  const leads =
    await sql`select dedupe_key, apply_url, source_url from public.leads where user_id = ${userId}`;
  const leadKeys = new Set(leads.map((l) => l.dedupe_key as string));
  const leadUrls = new Set(
    leads
      .flatMap((l) => [l.apply_url, l.source_url])
      .filter(Boolean)
      .map((u) => urlKey(u as string)),
  );
  const apps =
    await sql`select company_name, position from public.applications where user_id = ${userId}`;
  const appKeys = new Set(
    apps.map((a) => dedupeKey(a.company_name as string, a.position as string)),
  );

  const fresh: Candidate[] = [];
  for (const c of candidates.values()) {
    if (
      leadKeys.has(dedupeKey(c.company, c.title, c.location)) ||
      leadUrls.has(urlKey(c.url))
    )
      counts.alreadyLeads!++;
    else if (appKeys.has(dedupeKey(c.company, c.title)))
      counts.alreadyApplied!++;
    else fresh.push(c);
  }
  fresh.sort(
    (a, b) => (b.postedAt?.getTime() ?? 0) - (a.postedAt?.getTime() ?? 0),
  );

  // Split into ones we already have (refresh their details) and new ones (count against the cap).
  const existing = new Set<string>();
  for (let i = 0; i < fresh.length; i += 1000) {
    const ids = fresh.slice(i, i + 1000).map((c) => c.externalId);
    const rows =
      await sql`select source, external_id from public.postings where user_id = ${userId} and external_id = any(${ids}::text[])`;
    for (const r of rows) existing.add(`${r.source}\u0000${r.external_id}`);
  }
  const [{ n: addedToday }] = (await sql`
    select count(*)::int as n from public.postings where user_id = ${userId} and created_at > ${now}::timestamptz - interval '1 day'`) as unknown as [
    { n: number },
  ];
  let room = Math.max(0, cap - addedToday);
  const toWrite: Candidate[] = [];
  for (const c of fresh) {
    if (existing.has(`${c.source}\u0000${c.externalId}`)) toWrite.push(c);
    else if (room > 0) {
      toWrite.push(c);
      room--;
    } else counts.overCap!++;
  }

  for (let i = 0; i < toWrite.length; i += 500) {
    const rows = toWrite.slice(i, i + 500).map((c) => ({
      user_id: userId,
      source: c.source,
      external_id: c.externalId,
      company_name: c.company.slice(0, 200),
      title: c.title.slice(0, 300),
      location: c.location?.slice(0, 500) ?? null,
      url: c.url,
      posted_at: c.postedAt,
      details: sql.json({
        ...c.details,
        searchIds: c.searchIds,
      } as postgres.JSONValue),
    }));
    // Never touches status: a posting already handed out or judged stays that way. Keeps the first posted date
    // seen (SimplifyJobs dates come from a rough "age") and anything the AI added to details (e.g. "kept").
    const res = await sql`
      insert into public.postings ${sql(rows, "user_id", "source", "external_id", "company_name", "title", "location", "url", "posted_at", "details")}
      on conflict (user_id, source, external_id) do update set
        company_name = excluded.company_name, title = excluded.title, location = excluded.location, url = excluded.url,
        posted_at = coalesce(public.postings.posted_at, excluded.posted_at), details = public.postings.details || excluded.details
      returning (xmax = 0) as inserted`;
    for (const r of res) {
      if (r.inserted) counts.postingsAdded!++;
      else counts.postingsUpdated!++;
    }
  }

  steps.push({
    name: `Filter and save (${counts.postingsAdded} new)`,
    status: "done",
    at: new Date().toISOString(),
  });
  const allFailed =
    sourceResults.size > 0 &&
    [...sourceResults.values()].every((r) => r === null);
  const summary =
    `Checked ${sourceResults.size} source${sourceResults.size === 1 ? "" : "s"}: ${counts.fetched} postings, ` +
    `${counts.filteredOut} filtered out, ${counts.alreadyLeads} already leads, ${counts.postingsAdded} new for your AI to judge` +
    (counts.overCap
      ? ` (${counts.overCap} more held back by the daily limit of ${cap})`
      : "") +
    (counts.sourceErrors
      ? `. ${counts.sourceErrors} source${counts.sourceErrors === 1 ? "" : "s"} failed.`
      : ".");
  await sql`
    update public.runs set
      status = ${allFailed ? "failed" : "succeeded"}, finished_at = now(), last_activity_at = now(),
      steps = ${sql.json(steps as unknown as postgres.JSONValue)}, errors = ${sql.json(errors as unknown as postgres.JSONValue)},
      counts = ${sql.json({ ...counts, ...Object.fromEntries(Object.entries(dropped).map(([k, v]) => [`dropped_${k}`, v])) })},
      summary = ${summary}
    where id = ${runId} and user_id = ${userId}`;
  return counts;
}

/** A URL without tracking bits, query order or trailing slash, for "same link?" checks. */
export function urlKey(raw: string): string {
  try {
    const u = new URL(raw.trim());
    for (const k of [...u.searchParams.keys()])
      if (/^utm_/i.test(k) || k === "ref" || k === "source")
        u.searchParams.delete(k);
    u.searchParams.sort();
    const q = u.searchParams.toString();
    return `${u.host.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
  } catch {
    return normalize(raw);
  }
}

/** Runs fn over items with at most `size` running at once. */
async function runPool<T>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]!);
  };
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, worker),
  );
}
