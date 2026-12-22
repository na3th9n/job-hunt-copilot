/**
 * The 30-day no-response rule (spec §3.1 step 4). Runs as the server, so the
 * test always passes userId: other test files share this database.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyAutoReject } from "../../src/maintenance/auto-reject";
import { cleanup, makeUser, sql, type KeyUser } from "./connector-helpers";

const NOW = new Date("2026-12-21T14:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);

let a: KeyUser, b: KeyUser;
beforeAll(async () => {
  a = await makeUser({ prefix: "m6ar" });
  b = await makeUser({ prefix: "m6ar" });
});
afterAll(cleanup);

async function addApp(u: KeyUser, o: { company?: string; status?: string; dateApplied?: string | null; createdAt?: string } = {}) {
  const [r] = await sql`
    insert into public.applications (user_id, company_name, position, status, date_applied, dedupe_key, created_at)
    values (${u.id}, ${o.company ?? `Co ${randomUUID().slice(0, 6)}`}, 'Software Engineer', ${o.status ?? "applied"},
            ${o.dateApplied === undefined ? daysAgo(31) : o.dateApplied}, ${randomUUID()}, ${o.createdAt ?? NOW.toISOString()})
    returning id`;
  return r!.id as string;
}
async function addEvent(u: KeyUser, appId: string, type: string, at: string) {
  await sql`insert into public.application_events (user_id, application_id, type, occurred_at, summary) values (${u.id}, ${appId}, ${type}, ${at}, 'x')`;
}
async function addOutreach(u: KeyUser, company: string, status: string, via: "contact" | "application" = "contact", appId?: string) {
  const [c] = await sql`insert into public.contacts (user_id, company_name, name) values (${u.id}, ${via === "contact" ? company : null}, 'Made-up Person') returning id`;
  await sql`insert into public.outreach (user_id, contact_id, channel, status, application_id) values (${u.id}, ${c!.id}, 'linkedin', ${status}, ${appId ?? null})`;
}
const status = async (id: string) => (await sql`select status from public.applications where id = ${id}`)[0]!.status as string;
const run = (u: KeyUser) => applyAutoReject(sql, { now: NOW, log: () => {}, userId: u.id });

describe("applyAutoReject", () => {
  it("31 days with no reply → rejected, with the note, event and notification", async () => {
    const id = await addApp(a);
    await addEvent(a, id, "confirmation", `${daysAgo(31)}T10:00:00Z`); // the auto-confirmation doesn't count
    const res = await run(a);
    expect(res.autoRejected).toBeGreaterThanOrEqual(1);
    const [app] = await sql`select status, notes, last_activity_at from public.applications where id = ${id}`;
    expect(app!.status).toBe("rejected");
    expect(app!.notes).toBe("Assumed rejected: no response in 30+ days (auto, 2026-12-21)");
    const events = await sql`select type, summary from public.application_events where application_id = ${id} order by occurred_at`;
    expect(events.map((e) => e.type)).toEqual(["confirmation", "auto_rejected"]);
    expect(await sql`select 1 from public.notifications where user_id = ${a.id} and kind = 'auto_rejected' and dedupe_key = ${`auto_rejected:${id}`}`).toHaveLength(1);
  });

  it("exactly 30 days is left alone", async () => {
    const id = await addApp(a, { dateApplied: daysAgo(30) });
    await run(a);
    expect(await status(id)).toBe("applied");
  });

  it("with no date applied, created_at counts", async () => {
    const old = await addApp(a, { dateApplied: null, createdAt: `${daysAgo(40)}T12:00:00Z` });
    const recent = await addApp(a, { dateApplied: null, createdAt: `${daysAgo(10)}T12:00:00Z` });
    await run(a);
    expect(await status(old)).toBe("rejected");
    expect(await status(recent)).toBe("applied");
  });

  it("a later email from the company blocks it (event or Inbox item)", async () => {
    const withEvent = await addApp(a);
    await addEvent(a, withEvent, "manual", `${daysAgo(5)}T10:00:00Z`);
    const withInbox = await addApp(a);
    await sql`insert into public.inbox_items (user_id, gmail_message_id, received_at, summary, application_id)
              values (${a.id}, ${randomUUID()}, ${`${daysAgo(3)}T10:00:00Z`}, 'Recruiter asks for a call.', ${withInbox})`;
    await run(a);
    expect(await status(withEvent)).toBe("applied");
    expect(await status(withInbox)).toBe("applied");
  });

  it("an active outreach thread with the company blocks it", async () => {
    const byContact = await addApp(a, { company: "Outreachy Inc" });
    await addOutreach(a, "outreachy inc", "replied");
    const byApp = await addApp(a, { company: "Linked Co" });
    await addOutreach(a, "", "replied", "application", byApp);
    const sentOnly = await addApp(a, { company: "Sent Only" });
    await addOutreach(a, "Sent Only", "sent"); // no reply yet: doesn't count
    await run(a);
    expect(await status(byContact)).toBe("applied");
    expect(await status(byApp)).toBe("applied");
    expect(await status(sentOnly)).toBe("rejected");
  });

  it("other statuses are untouched", async () => {
    const ids = await Promise.all(["oa", "interview", "referred", "under_review", "incomplete", "offer", "rejected"].map((s) => addApp(a, { status: s, dateApplied: daysAgo(90) })));
    await run(a);
    expect(await Promise.all(ids.map(status))).toEqual(["oa", "interview", "referred", "under_review", "incomplete", "offer", "rejected"]);
  });

  it("other users are untouched, and running again changes nothing", async () => {
    const bApp = await addApp(b);
    await run(a);
    expect(await status(bApp)).toBe("applied");
    const again = await run(a);
    expect(again.autoRejected).toBe(0);
    await run(b);
    expect(await status(bApp)).toBe("rejected");
  });
});
