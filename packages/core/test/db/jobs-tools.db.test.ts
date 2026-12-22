/** Job search tools (M4): get_known_leads, save_leads, log_filtered_out. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { batch, call, cleanup, makeUser, must, sql, type KeyUser } from "./connector-helpers";

type SaveResult = {
  added: number;
  duplicates: number;
  rejected: number;
  results: Array<{ index: number; status: string; reason: string; leadId?: string; score?: number; band?: number }>;
};

const today = new Date().toISOString().slice(0, 10);
const lead = (over: Record<string, unknown> = {}) => ({
  company: "Acme Robotics",
  role: "Software Engineer, New Grad",
  location: "New York, NY",
  remote: "onsite",
  track: "Full-stack",
  postedAt: today,
  source: "ats",
  sourceUrl: "https://boards.greenhouse.io/acme",
  applyUrl: "https://boards.greenhouse.io/acme/jobs/1",
  notes: { what: "Builds warehouse robots.", size: "~200 people, Series C." },
  why: "New-grad full-stack role in NYC on a TypeScript stack.",
  factors: { skill_fit: 1, company_tier: 0.8, location: 1, reachability: 0.6, experience: 1, comp: 0.5 },
  verifiedLive: true,
  ...over,
});

let a: KeyUser, b: KeyUser;
beforeAll(async () => {
  a = await makeUser({ prefix: "jobs" });
  b = await makeUser({ prefix: "jobs" });
});
afterAll(cleanup);

describe("save_leads", () => {
  it("adds a lead with score, band, why, factors and verified date", async () => {
    const { runId } = await must<{ runId: string }>(a, "start_run", { kind: "job_search" });
    const r = await must<SaveResult>(a, "save_leads", { runId, leads: [lead()] });
    expect(r.added).toBe(1);
    const res = r.results[0]!;
    expect(res.status).toBe("added");
    expect(res.band).toBe(1);
    const [row] = await sql`select * from public.leads where id = ${res.leadId!}`;
    expect(row!.user_id).toBe(a.id);
    expect(row!.status).toBe("not_applied");
    expect(Number(row!.score)).toBe(res.score);
    expect(row!.priority_band).toBe(1);
    expect(row!.why).toMatch(/NYC/);
    expect(row!.run_id).toBe(runId);
    expect(row!.verified_live_at).not.toBeNull();
    expect(row!.score_breakdown.factors.recency.from).toBe("app");
    expect(row!.notes).toEqual({ what: "Builds warehouse robots.", size: "~200 people, Series C." });
    const [run] = await sql`select counts from public.runs where id = ${runId}`;
    expect(run!.counts).toMatchObject({ leadsAdded: 1 });
  });

  it("uses the search's weights and band cut-offs", async () => {
    const [s] = await sql`
      insert into public.search_configs (user_id, name, settings)
      values (${a.id}, 'Strict', ${sql.json({ bands: { band1: 99, band2: 98 } })}) returning id`;
    const r = await must<SaveResult>(a, "save_leads", { searchId: s!.id, leads: [lead({ company: "Strict Co" })] });
    expect(r.results[0]!.band).toBe(3);
    const [row] = await sql`select search_config_id from public.leads where id = ${r.results[0]!.leadId!}`;
    expect(row!.search_config_id).toBe(s!.id);
  });

  it("missing factors count as 0.5 and the result says so", async () => {
    const r = await must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Sparse Inc", factors: {}, postedAt: undefined })] });
    expect(r.results[0]!.score).toBe(50);
    expect(r.results[0]!.reason).toMatch(/not given, counted as 0.5/);
  });

  it("rejects bad leads one by one with reasons, and keeps the good ones", async () => {
    const r = await must<SaveResult>(a, "save_leads", {
      leads: [
        lead({ company: "Good One" }),
        lead({ company: "No Link", applyUrl: "javascript:alert(1)" }),
        lead({ company: "Long Why", why: "x".repeat(201) }),
        lead({ company: "Bad Source", source: "import" }),
        lead({ company: "Bad Factor", factors: { skill_fit: 2 } }),
        lead({ company: "Typo Factor", factors: { skillFit: 1 } }),
        { role: "No company", applyUrl: "https://x.com/j", why: "x", source: "web", verifiedLive: true },
        lead({ company: "Future", postedAt: "2099-01-01" }),
        "not an object",
      ],
    });
    expect(r.added).toBe(1);
    expect(r.rejected).toBe(8);
    const reasons = r.results.filter((x) => x.status === "rejected").map((x) => x.reason);
    expect(reasons[0]).toMatch(/applyUrl/);
    expect(reasons[1]).toMatch(/why/);
    expect(reasons[2]).toMatch(/source/);
    expect(reasons[3]).toMatch(/factors\.skill_fit/);
    expect(reasons[4]).toMatch(/skillFit|Unrecognized/i);
    expect(reasons[5]).toMatch(/company/);
    expect(reasons[6]).toMatch(/future/);
  });

  it("more than 50 leads in one call is refused", async () => {
    const r = await call(a, "save_leads", { leads: Array.from({ length: 51 }, (_, i) => lead({ company: `C${i}` })) });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/50/);
  });

  it("dedupes with the importer's key (company + role + location, normalized)", async () => {
    const r = await must<SaveResult>(a, "save_leads", {
      leads: [lead({ company: "ACME robotics!", role: "software engineer – new grad", location: "new york ny" }), lead({ company: "Dup Pair" }), lead({ company: "dup pair" })],
    });
    expect(r.results.map((x) => x.status)).toEqual(["duplicate", "added", "duplicate"]);
    expect(r.results[2]!.reason).toMatch(/earlier lead in this batch/);
    const [{ n }] = (await sql`select count(*)::int as n from public.leads where user_id = ${a.id} and company_name ilike 'acme%'`) as unknown as [{ n: number }];
    expect(n).toBe(1);
  });

  it("never overwrites a lead's status; updates facts only when the posting is newer", async () => {
    const first = await must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Keep Status", postedAt: "2026-12-01", why: "old why" })] });
    const id = first.results[0]!.leadId!;
    await sql`update public.leads set status = 'skipped' where id = ${id}`;

    // Same posting, older date: nothing changes.
    const older = await must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Keep Status", postedAt: "2026-11-01", why: "older why", verifiedLive: false })] });
    expect(older.results[0]).toMatchObject({ status: "duplicate", leadId: id });
    expect(older.results[0]!.reason).toMatch(/Skipped.*nothing changed/);

    // Newer date: facts update, status stays Skipped.
    const newer = await must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Keep Status", postedAt: today, why: "new why", applyUrl: "https://x.com/new" })] });
    expect(newer.results[0]!.reason).toMatch(/newer posting details.*not changed/);
    const [row] = await sql`select status, why, apply_url from public.leads where id = ${id}`;
    expect(row).toMatchObject({ status: "skipped", why: "new why", apply_url: "https://x.com/new" });
  });

  it("a duplicate of a Sheet-imported lead fills in the missing score without touching status", async () => {
    await sql`
      insert into public.leads (user_id, company_name, role_title, location, source, status, dedupe_key, posted_at)
      values (${a.id}, 'Imported Co', 'Engineer', 'Toronto', 'import', 'pending', 'imported co|engineer|toronto', '2026-12-20')`;
    const r = await must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Imported Co", role: "Engineer", location: "Toronto", postedAt: "2026-12-10" })] });
    expect(r.results[0]!.reason).toMatch(/filled in the missing score/);
    const [row] = await sql`select status, score, priority_band from public.leads where user_id = ${a.id} and company_name = 'Imported Co'`;
    expect(row!.status).toBe("pending");
    expect(row!.score).not.toBeNull();
  });

  it("skips roles already in Applications, and excluded companies", async () => {
    await sql`insert into public.applications (user_id, company_name, position, status) values (${a.id}, 'Applied Co', 'Frontend Engineer', 'applied')`;
    await sql`insert into public.profiles (user_id, excluded_companies) values (${a.id}, '{"Evil Defense Corp"}')
              on conflict (user_id) do update set excluded_companies = excluded.excluded_companies`;
    const r = await must<SaveResult>(a, "save_leads", {
      leads: [lead({ company: "applied co", role: "Frontend engineer" }), lead({ company: "Evil Defense Corp" })],
    });
    expect(r.results[0]).toMatchObject({ status: "duplicate" });
    expect(r.results[0]!.reason).toMatch(/Applications/);
    expect(r.results[1]).toMatchObject({ status: "rejected" });
    expect(r.results[1]!.reason).toMatch(/excluded/);
  });

  it("refuses another user's run or search", async () => {
    const { runId } = await must<{ runId: string }>(b, "start_run", { kind: "job_search" });
    const r = await call(a, "save_leads", { runId, leads: [lead({ company: "Sneaky" })] });
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/Run .* not found/);
    const [s] = await sql`insert into public.search_configs (user_id, name, settings) values (${b.id}, 'B', '{}'::jsonb) returning id`;
    const r2 = await must<SaveResult>(a, "save_leads", { searchId: s!.id, leads: [lead({ company: "Sneaky 2" })] });
    expect(r2.results[0]).toMatchObject({ status: "rejected" });
    expect(r2.results[0]!.reason).toMatch(/Search .* not found/);
  });

  it("one lead with a bad run or search id is rejected without dropping the rest", async () => {
    const { runId } = await must<{ runId: string }>(b, "start_run", { kind: "job_search" });
    const r = await must<SaveResult>(a, "save_leads", {
      leads: [lead({ company: "Fine Co" }), lead({ company: "Bad Run Co", runId }), lead({ company: "Bad Search Co", searchId: "99999999-9999-4999-8999-999999999999" })],
    });
    expect(r.results.map((x) => x.status)).toEqual(["added", "rejected", "rejected"]);
    expect(r.results[1]!.reason).toMatch(/Run .* not found/);
    expect(r.results[2]!.reason).toMatch(/Search .* not found/);
  });

  it("an older copy of a lead doesn't overwrite its link or remote type", async () => {
    const first = await must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Stable Co", remote: "remote", postedAt: "2026-12-10" })] });
    const id = first.results[0]!.leadId!;
    await sql`update public.leads set why = null where id = ${id}`;
    await must(a, "save_leads", { leads: [lead({ company: "Stable Co", remote: "unknown", postedAt: "2026-12-01", applyUrl: "https://x.com/stale" })] });
    const [row] = await sql`select remote_type, apply_url, posted_at, why from public.leads where id = ${id}`;
    expect(row!.remote_type).toBe("remote");
    expect(row!.apply_url).not.toBe("https://x.com/stale");
    expect(new Date(row!.posted_at).toISOString().slice(0, 10)).toBe("2026-12-10");
    expect(row!.why).not.toBeNull();
  });

  it("two calls saving the same new lead at once: one adds, the other reports a duplicate", async () => {
    const [x, y] = await Promise.all([
      must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Race Co" })] }),
      must<SaveResult>(a, "save_leads", { leads: [lead({ company: "Race Co" })] }),
    ]);
    expect([x.added, y.added].sort()).toEqual([0, 1]);
  });

  it("a batch can use $run from start_run", async () => {
    const res = await batch(a, [
      { tool: "start_run", input: { kind: "job_search" } },
      { tool: "save_leads", input: { runId: "$run", leads: [lead({ company: "Batch Co" })] } },
      { tool: "log_filtered_out", input: { runId: "$run", items: [{ source: "simplify", company: "Mil Co", role: "SWE", reason: "Defense company" }] } },
    ]);
    expect(res.every((r) => r.ok)).toBe(true);
    const runId = (res[0] as { result: { runId: string } }).result.runId;
    const [run] = await sql`select counts from public.runs where id = ${runId}`;
    expect(run!.counts).toMatchObject({ leadsAdded: 1, filteredOut: 1 });
  });
});

describe("get_known_leads", () => {
  it("lists the user's own leads (any status) and applications, compactly", async () => {
    const r = await must<{ leads: Array<Record<string, unknown>>; applications: Array<Record<string, unknown>> }>(a, "get_known_leads");
    const keep = r.leads.find((l) => l.company === "Keep Status");
    expect(keep).toMatchObject({ role: "Software Engineer, New Grad", status: "Skipped", url: "https://x.com/new" });
    expect(r.leads.find((l) => l.company === "Imported Co")?.status).toBe("On hold");
    expect(r.applications.find((x) => x.company === "Applied Co")).toMatchObject({ role: "Frontend Engineer", status: "applied" });
    expect(Object.keys(keep!).sort()).toEqual(["company", "location", "role", "status", "url"]);
  });

  it("user B never sees user A's leads", async () => {
    await must(b, "save_leads", { leads: [lead({ company: "B Only" })] });
    const rb = await must<{ leads: Array<{ company: string }>; applications: unknown[] }>(b, "get_known_leads");
    expect(rb.leads.map((l) => l.company)).toEqual(["B Only"]);
    expect(rb.applications).toEqual([]);
    const ra = await must<{ leads: Array<{ company: string }> }>(a, "get_known_leads");
    expect(ra.leads.map((l) => l.company)).not.toContain("B Only");
  });
});

describe("log_filtered_out", () => {
  it("logs items with reasons; each user sees only their own", async () => {
    const { runId } = await must<{ runId: string }>(a, "start_run", { kind: "job_search" });
    const r = await must<{ logged: number }>(a, "log_filtered_out", {
      runId,
      items: [
        { source: "simplify", company: "Old Co", role: "SWE II", url: "https://x.com/1", reason: "Needs 3+ years" },
        { source: "web", company: "Intern Co", role: "SWE Intern", reason: "Internship" },
      ],
    });
    expect(r.logged).toBe(2);
    const [run] = await sql`select counts from public.runs where id = ${runId}`;
    expect(run!.counts).toMatchObject({ filteredOut: 2 });
    const mine = await sql`select user_id, reason from public.filtered_out where run_id = ${runId}`;
    expect(mine.every((m) => m.user_id === a.id)).toBe(true);

    // B, as themselves (RLS), can't see A's log.
    const seenByB = await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: b.id, role: "authenticated" })}, true)`;
      await tx.unsafe("set local role authenticated");
      return tx`select id from public.filtered_out where user_id = ${a.id}`;
    });
    expect(seenByB.length).toBe(0);
  });

  it("logging the same posting and reason again keeps one row (newest run)", async () => {
    const r1 = await must<{ runId: string }>(a, "start_run", { kind: "job_search" });
    const r2 = await must<{ runId: string }>(a, "start_run", { kind: "job_search" });
    const item = { source: "web", company: "Repeat Co", role: "SWE III", reason: "Needs 5+ years" };
    await must(a, "log_filtered_out", { runId: r1.runId, items: [item, { ...item, company: "repeat co" }] });
    await must(a, "log_filtered_out", { runId: r2.runId, items: [item, { ...item, reason: "Needs 6+ years" }] });
    const rows = await sql`select run_id, reason from public.filtered_out where user_id = ${a.id} and company ilike 'repeat co' order by reason`;
    expect(rows.map((x) => x.reason)).toEqual(["Needs 5+ years", "Needs 6+ years"]);
    expect(rows.every((x) => x.run_id === r2.runId)).toBe(true);
  });

  it("rejects a reason over 200 characters, a bad url and another user's run", async () => {
    const long = await call(a, "log_filtered_out", { items: [{ source: "web", reason: "x".repeat(201) }] });
    expect(!long.ok && long.error).toMatch(/reason/);
    const url = await call(a, "log_filtered_out", { items: [{ source: "web", reason: "x", url: "ftp://x" }] });
    expect(!url.ok && url.error).toMatch(/url/);
    const { runId } = await must<{ runId: string }>(b, "start_run", { kind: "job_search" });
    const other = await call(a, "log_filtered_out", { runId, items: [{ source: "web", reason: "x" }] });
    expect(!other.ok && other.error).toMatch(/not found/);
  });
});
