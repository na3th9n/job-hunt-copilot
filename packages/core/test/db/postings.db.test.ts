/** The app's own job-source fetch (D19) and the postings tools, against the local Supabase. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fetchSourcesWith } from "../../src/maintenance/fetch";
import { call, cleanup, makeUser, must, sql, type KeyUser } from "./connector-helpers";

const fx = (name: string) => readFileSync(join(__dirname, "../fixtures/sources", name), "utf8");
// Fixture dates are mid-December 2026; "now" sits just after them.
const NOW = new Date("2026-12-20T12:00:00Z");

/** A fake fetch serving the fixtures; lever/broken fails. Counts calls per URL. */
function fakeFetch() {
  const calls: string[] = [];
  const f = vi.fn(async (url: string) => {
    calls.push(url);
    if (url.includes("SimplifyJobs")) return new Response(fx("simplify-readme.md"));
    if (url.includes("greenhouse")) return new Response(fx("greenhouse-board.json"));
    if (url.includes("ashbyhq")) return new Response(fx("ashby-board.json"));
    if (url.includes("lever.co/v0/postings/broken")) return new Response("oops", { status: 500 });
    if (url.includes("lever")) return new Response(fx("lever-board.json"));
    return new Response("", { status: 404 });
  });
  return { fetchImpl: f as unknown as typeof fetch, calls };
}

async function addSearch(user: KeyUser, settings: Record<string, unknown>, enabled = true) {
  const [r] = await sql`
    insert into public.search_configs (user_id, name, settings, enabled)
    values (${user.id}, 'Test search', ${sql.json(settings as never)}, ${enabled}) returning id`;
  return r!.id as string;
}

const postingsOf = (user: KeyUser) =>
  sql`select source, external_id, company_name, title, status, details from public.postings where user_id = ${user.id} order by external_id`;

let a: KeyUser, b: KeyUser, c: KeyUser;
beforeAll(async () => {
  a = await makeUser({ prefix: "post" });
  b = await makeUser({ prefix: "post" });
  c = await makeUser({ prefix: "post" });
  // a: SimplifyJobs + two boards, wide look-back. b: SimplifyJobs only, Toronto. c: search switched off.
  await addSearch(a, { sources: ["simplify", "ats"], atsBoards: ["greenhouse/examplepay", "ashby/examplelinear", "lever/broken"], lookbackDays: 60 });
  await addSearch(a, { sources: ["simplify", "ats"], atsBoards: ["greenhouse/examplepay"], lookbackDays: 60, locations: ["Austin"] });
  await addSearch(b, { sources: ["simplify"], locations: ["Toronto"], lookbackDays: 60 });
  await addSearch(c, { sources: ["simplify"] }, false);
  // a already has one of the SimplifyJobs roles as a lead.
  await sql`
    insert into public.leads (user_id, company_name, role_title, location, source, dedupe_key)
    values (${a.id}, 'Acme Widgets', 'Software Engineer 1 - Platform', 'Austin, TX', 'manual', 'acme widgets|software engineer 1 platform|austin tx')`;
});
afterAll(cleanup);

describe("fetchSources", () => {
  let first: Record<string, number>;
  let calls: string[];
  it("fetches each source once, filters, and saves postings per user", async () => {
    const ff = fakeFetch();
    calls = ff.calls;
    // Scoped to our users: the local database is shared with other test files.
    first = await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: ff.fetchImpl, userId: a.id });
    await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: ff.fetchImpl, userId: b.id });
    expect(await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: ff.fetchImpl, userId: c.id })).toMatchObject({ users: 0 });
    // a has two searches using SimplifyJobs and the same board: each is fetched once per run
    expect(calls.filter((u) => u.includes("SimplifyJobs"))).toHaveLength(2); // a's run + b's run
    expect(calls.filter((u) => u.includes("examplepay"))).toHaveLength(1);

    const pa = await postingsOf(a);
    const titles = pa.map((p) => `${p.company_name} | ${p.title}`).sort();
    expect(titles).toEqual(
      [
        // SimplifyJobs: Acme's first role is already a lead. Bigco needs U.S. citizenship: kept, and flagged for the AI.
        "Acme Widgets | Frontend Engineer – Early Career",
        "Bigco | Software Development Engineer New Grad",
        "Maple Systems | Junior Backend Developer",
        "Data Labs | Machine Learning Engineer, New Grad",
        // Greenhouse: senior and sales roles filtered out
        "ExamplePay | Software Engineer, New Grad",
        // Ashby: both listed engineering roles
        "Examplelinear | Software Engineer, Early Career",
        "Examplelinear | Internal Tools Engineer",
      ].sort(),
    );
    expect(pa.every((p) => p.status === "new")).toBe(true);
    expect(pa.find((p) => p.company_name === "Bigco")!.details).toMatchObject({ citizenshipRequired: true });

    // b only wants Toronto: Maple Systems (Toronto) plus the roles open to remote work
    const pb = await postingsOf(b);
    expect(pb.map((p) => p.title).sort()).toEqual(["Frontend Engineer – Early Career", "Junior Backend Developer", "Machine Learning Engineer, New Grad"]);
    // c's search is off
    expect(await postingsOf(c)).toHaveLength(0);
  });

  it("records a fetch run with counts, steps and the failing source", async () => {
    const [run] = await sql`select * from public.runs where user_id = ${a.id} and type = 'fetch' order by created_at desc limit 1`;
    expect(run!.channel).toBe("app");
    expect(run!.status).toBe("succeeded");
    expect(run!.counts).toMatchObject({ postingsAdded: 7, alreadyLeads: 1, sourceErrors: 1 });
    expect((run!.errors as Array<{ step: string }>)[0]!.step).toMatch(/lever\/broken/);
    expect((run!.steps as Array<{ name: string; status: string }>).some((s) => s.status === "failed")).toBe(true);
    expect(run!.summary).toMatch(/7 new/);
    expect(first).toMatchObject({ users: 1, postingsAdded: 7, sourceErrors: 1 });
  });

  it("a second run adds nothing and never resets a posting's status", async () => {
    await sql`update public.postings set status = 'judged' where user_id = ${b.id}`;
    const res = await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: fakeFetch().fetchImpl, userId: b.id });
    expect(res.postingsAdded).toBe(0);
    const pb = await postingsOf(b);
    expect(pb).toHaveLength(3);
    expect(pb.every((p) => p.status === "judged")).toBe(true);
  });

  it("with userId, only that user is fetched", async () => {
    const before = (await sql`select count(*)::int n from public.runs where user_id = ${a.id} and type = 'fetch'`)[0]!.n;
    await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: fakeFetch().fetchImpl, userId: b.id });
    const after = (await sql`select count(*)::int n from public.runs where user_id = ${a.id} and type = 'fetch'`)[0]!.n;
    expect(after).toBe(before);
  });

  it("the daily cap holds back the rest", async () => {
    const d = await makeUser({ prefix: "post" });
    await addSearch(d, { sources: ["simplify"], lookbackDays: 60 });
    const res = await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: fakeFetch().fetchImpl, userId: d.id, dailyCap: 2 });
    expect(res.postingsAdded).toBe(2);
    const [run] = await sql`select counts from public.runs where user_id = ${d.id} and type = 'fetch'`;
    expect(run!.counts).toMatchObject({ postingsAdded: 2, overCap: 3 });
    // newest first: Bigco (today) and Acme Platform (2 days) make it; Data Labs, Maple and Acme Frontend wait
    expect((await postingsOf(d)).map((p) => p.title).sort()).toEqual(["Software Development Engineer New Grad", "Software Engineer 1 - Platform"]);
  });
});

describe("get_new_postings / mark_postings_judged", () => {
  it("hands each posting out once, newest first, only to its owner", async () => {
    const r1 = await must<{ postings: Array<{ id: string; company: string; postedAt: string | null }>; remaining: number }>(a, "get_new_postings", { limit: 4 });
    expect(r1.postings).toHaveLength(4);
    const dates = r1.postings.map((p) => p.postedAt ?? "");
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(r1.remaining).toBe(3);
    const r2 = await must<{ postings: Array<{ id: string }> }>(a, "get_new_postings", {});
    expect(r2.postings).toHaveLength(3);
    expect(new Set([...r1.postings, ...r2.postings].map((p) => p.id)).size).toBe(7);
    const r3 = await must<{ postings: unknown[] }>(a, "get_new_postings", {});
    expect(r3.postings).toHaveLength(0);
    // b's are all judged; b never sees a's
    const rb = await must<{ postings: unknown[] }>(b, "get_new_postings", {});
    expect(rb.postings).toHaveLength(0);
  });

  it("postings handed out over 2 days ago and never judged come back", async () => {
    await sql`update public.postings set handed_out_at = now() - interval '3 days' where user_id = ${a.id} and company_name = 'Data Labs'`;
    const r = await must<{ postings: Array<{ company: string }> }>(a, "get_new_postings", {});
    expect(r.postings.map((p) => p.company)).toEqual(["Data Labs"]);
  });

  it("mark judged: own postings only, counted on the run", async () => {
    const ids = (await sql`select id from public.postings where user_id = ${a.id}`).map((r) => r.id as string);
    const bIds = (await sql`select id from public.postings where user_id = ${b.id}`).map((r) => r.id as string);
    await sql`update public.postings set status = 'handed_out' where user_id = ${b.id}`;
    const { runId } = await must<{ runId: string }>(a, "start_run", { kind: "job_search" });
    const r = await must<{ judged: number }>(a, "mark_postings_judged", { ids: [...ids, ...bIds], runId });
    expect(r.judged).toBe(ids.length);
    expect((await sql`select status from public.postings where user_id = ${b.id}`).every((p) => p.status === "handed_out")).toBe(true);
    const [run] = await sql`select counts from public.runs where id = ${runId}`;
    expect(run!.counts).toMatchObject({ postingsJudged: ids.length });
    // judged ones never come back
    await sql`update public.postings set handed_out_at = now() - interval '9 days' where user_id = ${a.id}`;
    expect((await must<{ postings: unknown[] }>(a, "get_new_postings", {})).postings).toHaveLength(0);
  });

  it("searchId: only postings found for that search; keptIds are recorded", async () => {
    const e = await makeUser({ prefix: "post" });
    const austin = await addSearch(e, { sources: ["simplify"], lookbackDays: 60, locations: ["Austin"] });
    const toronto = await addSearch(e, { sources: ["simplify"], lookbackDays: 60, locations: ["Toronto"] });
    await fetchSourcesWith(sql, { now: NOW, log: () => {}, fetchImpl: fakeFetch().fetchImpl, userId: e.id });
    const r = await must<{ postings: Array<{ id: string; company: string; searchIds: string[] }> }>(e, "get_new_postings", { searchId: toronto });
    expect(r.postings.map((p) => p.company).sort()).toEqual(["Acme Widgets", "Data Labs", "Maple Systems"]); // Toronto + remote roles
    expect(r.postings.every((p) => p.searchIds.includes(toronto))).toBe(true);
    const rest = await must<{ postings: Array<{ company: string }> }>(e, "get_new_postings", { searchId: austin });
    expect(rest.postings.map((p) => p.company)).toEqual(["Acme Widgets"]); // Austin's platform role; shared ones already handed out
    const keep = r.postings.find((p) => p.company === "Maple Systems")!.id;
    const res = await must<{ judged: number; kept: number }>(e, "mark_postings_judged", { ids: r.postings.map((p) => p.id), keptIds: [keep] });
    expect(res).toEqual({ ok: true, judged: 3, kept: 1 });
    const [row] = await sql`select details->>'kept' as kept, status from public.postings where id = ${keep}`;
    expect(row).toEqual({ kept: "true", status: "judged" });
    // A later fetch (a day on, so SimplifyJobs ages shift) keeps "kept", the status and the first posted date.
    const [before] = await sql`select posted_at from public.postings where id = ${keep}`;
    await fetchSourcesWith(sql, { now: new Date(NOW.getTime() + 86_400_000), log: () => {}, fetchImpl: fakeFetch().fetchImpl, userId: e.id });
    const [after] = await sql`select details->>'kept' as kept, status, posted_at from public.postings where id = ${keep}`;
    expect(after).toEqual({ kept: "true", status: "judged", posted_at: before!.posted_at });
  });

  it("bad input is refused", async () => {
    expect((await call(a, "get_new_postings", { limit: 500 })).ok).toBe(false);
    expect((await call(a, "mark_postings_judged", { ids: ["nope"] })).ok).toBe(false);
  });
});
