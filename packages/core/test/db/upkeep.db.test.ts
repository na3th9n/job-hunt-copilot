/** Lead upkeep (spec §3.2 step 1): expiry and applied matching, against the local Supabase. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyLeadUpkeep } from "../../src/maintenance/upkeep";
import { cleanup, makeUser, sql, type KeyUser } from "./connector-helpers";

const NOW = new Date("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * DAY - extraMs);

let n = 0;
async function lead(user: KeyUser, l: { company?: string; role?: string; status?: string; postedAt?: Date | null; createdAt?: Date; searchId?: string }) {
  const company = l.company ?? `Co ${++n}`;
  const role = l.role ?? "Software Engineer";
  const [r] = await sql`
    insert into public.leads (user_id, company_name, role_title, source, status, posted_at, created_at, search_config_id, dedupe_key, status_changed_at)
    values (${user.id}, ${company}, ${role}, 'manual', ${l.status ?? "not_applied"}, ${l.postedAt ?? null}, ${l.createdAt ?? NOW},
            ${l.searchId ?? null}, ${`${company}|${role}|${++n}`}, ${ago(100)})
    returning id`;
  return r!.id as string;
}
const statusOf = async (id: string) => (await sql`select status, status_changed_at from public.leads where id = ${id}`)[0]!;

let a: KeyUser, b: KeyUser;
const ids: Record<string, string> = {};
let appId: string, bLead: string;

beforeAll(async () => {
  a = await makeUser({ prefix: "upkeep" });
  b = await makeUser({ prefix: "upkeep" });
  const [sc] = await sql`insert into public.search_configs (user_id, name, settings) values (${a.id}, 'Short', ${sql.json({ expiryDays: 10 })}) returning id`;

  ids.exactly30 = await lead(a, { postedAt: ago(30) });
  ids.justOver30 = await lead(a, { postedAt: ago(30, 1000) });
  ids.noDateOld = await lead(a, { postedAt: null, createdAt: ago(31) });
  ids.noDateNew = await lead(a, { postedAt: null, createdAt: ago(29) });
  ids.searchExpiry = await lead(a, { postedAt: ago(11), searchId: sc!.id as string });
  ids.searchFresh = await lead(a, { postedAt: ago(9), searchId: sc!.id as string });
  ids.skippedOld = await lead(a, { status: "skipped", postedAt: ago(90) });
  ids.pendingOld = await lead(a, { status: "pending", postedAt: ago(90) });

  // Applied matching: same company (ignoring "Inc." and case) and role
  ids.matched = await lead(a, { company: "Acme Robotics", role: "Backend Engineer", postedAt: ago(90) });
  ids.pendingMatch = await lead(a, { company: "Hold Co", role: "Data Engineer", status: "pending" });
  const [app] = await sql`
    insert into public.applications (user_id, company_name, position, status) values (${a.id}, 'ACME Robotics, Inc.', 'Backend engineer', 'applied') returning id`;
  appId = app!.id as string;
  await sql`insert into public.applications (user_id, company_name, position, status) values (${a.id}, 'Hold Co', 'Data Engineer', 'applied')`;

  // Another user: old lead and a matching application of a's company: never touched by a's run
  bLead = await lead(b, { company: "Acme Robotics", role: "Backend Engineer", postedAt: ago(90) });
});
afterAll(cleanup);

describe("applyLeadUpkeep", () => {
  let counts: Record<string, number>;
  it("runs for one user", async () => {
    counts = await applyLeadUpkeep(sql, { now: NOW, log: () => {}, userId: a.id });
    expect(counts).toEqual({ expired: 3, markedApplied: 1, applicationsLinked: 1 });
  });
  it("expires 'not applied' leads strictly older than the limit (posted date, else added date)", async () => {
    expect((await statusOf(ids.exactly30!)).status).toBe("not_applied");
    expect((await statusOf(ids.justOver30!)).status).toBe("expired");
    expect((await statusOf(ids.noDateOld!)).status).toBe("expired");
    expect((await statusOf(ids.noDateNew!)).status).toBe("not_applied");
    expect((await statusOf(ids.justOver30!)).status_changed_at.getTime()).toBe(NOW.getTime());
  });
  it("uses the lead's search's expiryDays", async () => {
    expect((await statusOf(ids.searchExpiry!)).status).toBe("expired");
    expect((await statusOf(ids.searchFresh!)).status).toBe("not_applied");
  });
  it("never touches skipped or on-hold leads", async () => {
    expect((await statusOf(ids.skippedOld!)).status).toBe("skipped");
    expect((await statusOf(ids.pendingOld!)).status).toBe("pending");
    expect((await statusOf(ids.pendingMatch!)).status).toBe("pending");
  });
  it("a lead matching an application becomes applied (not expired) and gets linked", async () => {
    expect((await statusOf(ids.matched!)).status).toBe("applied");
    const [app] = await sql`select lead_id from public.applications where id = ${appId}`;
    expect(app!.lead_id).toBe(ids.matched);
  });
  it("other users are untouched", async () => {
    expect((await statusOf(bLead)).status).toBe("not_applied");
  });
  it("running again changes nothing", async () => {
    expect(await applyLeadUpkeep(sql, { now: NOW, log: () => {}, userId: a.id })).toEqual({ expired: 0, markedApplied: 0, applicationsLinked: 0 });
  });
});
