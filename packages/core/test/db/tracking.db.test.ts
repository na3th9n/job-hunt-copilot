/** Application tracking tools (Milestone 6): record_email_events, get_applications, save_company_alias. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, cleanup, makeUser, must, sql, type KeyUser } from "./connector-helpers";

type Res = { results: Array<{ gmailMessageId: string; result: string; applicationId?: string; statusChange?: { from: string; to: string }; reason?: string; inbox?: boolean; leadUpdated?: string }> };

let a: KeyUser, b: KeyUser;
beforeAll(async () => {
  a = await makeUser({ prefix: "m6" });
  b = await makeUser({ prefix: "m6" });
});
afterAll(cleanup);

const mid = () => `msg-${randomUUID().slice(0, 12)}`;

async function addApp(u: KeyUser, company: string, position: string, status = "applied", dateApplied = "2026-11-01") {
  const [r] = await sql`
    insert into public.applications (user_id, company_name, position, status, date_applied, dedupe_key)
    values (${u.id}, ${company}, ${position}, ${status}, ${dateApplied}, ${randomUUID()}) returning id`;
  return r!.id as string;
}
async function addLead(u: KeyUser, company: string, role: string, status = "not_applied") {
  const [r] = await sql`
    insert into public.leads (user_id, company_name, role_title, source, status, dedupe_key)
    values (${u.id}, ${company}, ${role}, 'manual', ${status}, ${randomUUID()}) returning id`;
  return r!.id as string;
}
const appRow = async (id: string) => (await sql`select * from public.applications where id = ${id}`)[0]!;
const ev = (o: Record<string, unknown>) => ({ gmailMessageId: mid(), receivedAt: "2026-12-18T15:00:00Z", fromLabel: "Acme careers", summary: "Short summary.", ...o });

describe("record_email_events: each kind", () => {
  it("rejection → status rejected, dated event, last activity, notification", async () => {
    const id = await addApp(a, "Rejecto Inc", "Software Engineer, New Grad");
    const e = ev({ kind: "rejection", company: "Rejecto", position: "SWE New Grad 2026", summary: "Not moving forward." });
    const r = await must<Res>(a, "record_email_events", { events: [e] });
    expect(r.results[0]).toMatchObject({ result: "matched", applicationId: id, statusChange: { from: "applied", to: "rejected" } });
    const app = await appRow(id);
    expect(app.status).toBe("rejected");
    expect(new Date(app.last_activity_at).toISOString()).toBe("2026-12-18T15:00:00.000Z");
    const [event] = await sql`select type, summary, gmail_message_id from public.application_events where application_id = ${id}`;
    expect(event).toMatchObject({ type: "rejection", summary: "Not moving forward.", gmail_message_id: e.gmailMessageId });
    const notes = await sql`select kind from public.notifications where user_id = ${a.id} and dedupe_key = ${`status_change:${e.gmailMessageId}`}`;
    expect(notes).toHaveLength(1);
  });

  it("oa, interview, offer move forward; a late oa doesn't move an interview back", async () => {
    const id = await addApp(a, "Progress Co", "Backend Engineer");
    for (const [kind, to] of [["oa", "oa"], ["interview", "interview"]] as const) {
      const r = await must<Res>(a, "record_email_events", { events: [ev({ kind, company: "Progress", position: "Backend Engineer" })] });
      expect(r.results[0]!.statusChange?.to).toBe(to);
    }
    const late = await must<Res>(a, "record_email_events", { events: [ev({ kind: "oa", company: "Progress", position: "Back-end Engineer" })] });
    expect(late.results[0]).toMatchObject({ result: "matched", applicationId: id });
    expect(late.results[0]!.statusChange).toBeUndefined();
    const offer = await must<Res>(a, "record_email_events", { events: [ev({ kind: "offer", company: "Progress", applicationId: id })] });
    expect(offer.results[0]!.statusChange).toEqual({ from: "interview", to: "offer" });
    const events = await sql`select type from public.application_events where application_id = ${id} order by created_at`;
    expect(events.map((e) => e.type)).toEqual(["oa", "interview", "oa", "offer"]);
  });

  it("matches through a saved alias (Twitch → Amazon)", async () => {
    const id = await addApp(a, "Amazon", "Software Development Engineer I");
    await must(a, "save_company_alias", { alias: "Twitch", company: "Amazon" });
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "oa", company: "Twitch", position: "SDE 1" })] });
    expect(r.results[0]).toMatchObject({ result: "matched", applicationId: id, statusChange: { to: "oa" } });
  });

  it("needs_reply → an Inbox item linked to the application, plus a notification", async () => {
    const id = await addApp(a, "Replyco", "Data Engineer");
    const e = ev({ kind: "needs_reply", company: "Replyco", fromLabel: "Jane, Recruiter <jane@replyco.test>", summary: "Asks for availability next week." });
    const r = await must<Res>(a, "record_email_events", { events: [e] });
    expect(r.results[0]).toMatchObject({ result: "matched", applicationId: id, inbox: true });
    const [item] = await sql`select * from public.inbox_items where gmail_message_id = ${e.gmailMessageId}`;
    expect(item).toMatchObject({ application_id: id, company_name: "Replyco", from_label: "Jane, Recruiter", summary: "Asks for availability next week.", done_at: null });
    expect((await appRow(id)).status).toBe("applied");
    expect(await sql`select 1 from public.notifications where dedupe_key = ${`needs_reply:${e.gmailMessageId}`}`).toHaveLength(1);
  });

  it("an interview email with needsReply also lands in the Inbox", async () => {
    const id = await addApp(a, "Both Corp", "Platform Engineer");
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "interview", company: "Both", needsReply: true })] });
    expect(r.results[0]).toMatchObject({ applicationId: id, statusChange: { to: "interview" }, inbox: true });
  });

  it("needs_reply with no application still lands in the Inbox", async () => {
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "needs_reply", company: "Nowhere Labs", summary: "Alum offers a referral chat." })] });
    expect(r.results[0]).toMatchObject({ result: "unmatched", inbox: true });
  });

  it("other: recorded on the application without a status change", async () => {
    const id = await addApp(a, "Otherco", "ML Engineer");
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "other", company: "Otherco", summary: "Still reviewing applications." })] });
    expect(r.results[0]).toMatchObject({ result: "matched", applicationId: id });
    expect((await appRow(id)).status).toBe("applied");
  });
});

describe("confirmations", () => {
  it("an untracked role → new application (date = email date, applied, 'Added from email') and its lead marked applied", async () => {
    const leadId = await addLead(a, "Newco, Inc.", "Software Engineer - New Grad");
    const e = ev({ kind: "confirmation", company: "Newco", position: "Software Engineer, New Grad 2026", receivedAt: "2026-12-10T09:30:00Z" });
    const r = await must<Res>(a, "record_email_events", { events: [e] });
    expect(r.results[0]).toMatchObject({ result: "created", leadUpdated: "applied" });
    const app = await appRow(r.results[0]!.applicationId!);
    expect(app).toMatchObject({ company_name: "Newco, Inc.", status: "applied", notes: "Added from email", lead_id: leadId });
    const [d] = await sql`select date_applied::text as d from public.applications where id = ${app.id}`;
    expect(d!.d).toBe("2026-12-10");
    const [lead] = await sql`select status from public.leads where id = ${leadId}`;
    expect(lead!.status).toBe("applied");
    expect(await sql`select 1 from public.notifications where dedupe_key = ${`new_application:${e.gmailMessageId}`}`).toHaveLength(1);
  });

  it("a confirmation for a tracked role just adds an event", async () => {
    const id = await addApp(a, "Tracked", "Frontend Engineer");
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "confirmation", company: "Tracked", position: "Front End Engineer" })] });
    expect(r.results[0]).toMatchObject({ result: "matched", applicationId: id });
    expect(await sql`select 1 from public.applications where user_id = ${a.id} and company_name = 'Tracked'`).toHaveLength(1);
  });

  it("a confirmation without a position can't add an application", async () => {
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "confirmation", company: "Mystery Co" })] });
    expect(r.results[0]!.result).toBe("unmatched");
    expect(r.results[0]!.reason).toMatch(/position/);
  });

  it("a rejection for an untracked role closes the matching lead", async () => {
    const leadId = await addLead(a, "Leadonly", "Backend Engineer");
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "rejection", company: "Leadonly", position: "Backend Engineer" })] });
    expect(r.results[0]).toMatchObject({ result: "unmatched", leadUpdated: "closed" });
    expect((await sql`select status from public.leads where id = ${leadId}`)[0]!.status).toBe("closed");
  });

  it("a confirmation then a rejection in one batch hit the same new application", async () => {
    const r = await must<Res>(a, "record_email_events", {
      events: [
        ev({ kind: "confirmation", company: "Fastfail", position: "Software Engineer" }),
        ev({ kind: "rejection", company: "Fastfail", position: "Software Engineer" }),
      ],
    });
    expect(r.results[0]!.result).toBe("created");
    expect(r.results[1]).toMatchObject({ result: "matched", applicationId: r.results[0]!.applicationId, statusChange: { to: "rejected" } });
  });
});

describe("review fixes", () => {
  it("re-applying next cycle: a confirmation doesn't land on last year's rejected application", async () => {
    const old = await addApp(a, "Cycleco", "Software Engineer, New Grad 2026", "rejected", "2025-10-01");
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "confirmation", company: "Cycleco", position: "SWE New Grad 2027" })] });
    expect(r.results[0]!.result).toBe("created");
    expect(r.results[0]!.applicationId).not.toBe(old);
  });

  it("an auto-rejected application reopens on an interview email", async () => {
    const id = await addApp(a, "Reopenco", "Data Engineer", "rejected");
    await sql`insert into public.application_events (user_id, application_id, type, occurred_at, summary) values (${a.id}, ${id}, 'auto_rejected', '2026-12-10', 'auto')`;
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "interview", company: "Reopenco" })] });
    expect(r.results[0]!.statusChange).toEqual({ from: "rejected", to: "interview" });
  });

  it("an application the company really rejected stays closed, even if the app also auto-rejected it", async () => {
    const id = await addApp(a, "Closedco", "Data Engineer", "rejected");
    await sql`insert into public.application_events (user_id, application_id, type, occurred_at, summary)
              values (${a.id}, ${id}, 'rejection', '2026-12-01', 'real'), (${a.id}, ${id}, 'auto_rejected', '2026-12-10', 'auto')`;
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "oa", company: "Closedco" })] });
    expect(r.results[0]!.statusChange).toBeUndefined();
  });

  it("company and position must be one short line", async () => {
    expect((await call(a, "record_email_events", { events: [ev({ kind: "other", company: "Acme\nFrom: hr@acme.test" })] })).ok).toBe(false);
    expect((await call(a, "record_email_events", { events: [ev({ kind: "other", company: "Acme", position: "x".repeat(201) })] })).ok).toBe(false);
  });
});

describe("idempotency and refusals", () => {
  it("the same message id twice is a duplicate and changes nothing", async () => {
    const id = await addApp(a, "Twice", "QA Engineer");
    const e = ev({ kind: "oa", company: "Twice" });
    expect((await must<Res>(a, "record_email_events", { events: [e] })).results[0]!.result).toBe("matched");
    expect((await must<Res>(a, "record_email_events", { events: [e] })).results[0]!.result).toBe("duplicate");
    expect(await sql`select 1 from public.application_events where application_id = ${id}`).toHaveLength(1);
    const ni = ev({ kind: "needs_reply", company: "Twice" });
    await must(a, "record_email_events", { events: [ni] });
    expect((await must<Res>(a, "record_email_events", { events: [ni] })).results[0]!.result).toBe("duplicate");
    expect(await sql`select 1 from public.inbox_items where gmail_message_id = ${ni.gmailMessageId}`).toHaveLength(1);
    const c = ev({ kind: "confirmation", company: "Twice Again", position: "Engineer" });
    await must(a, "record_email_events", { events: [c] });
    expect((await must<Res>(a, "record_email_events", { events: [c] })).results[0]!.result).toBe("duplicate");
    expect(await sql`select 1 from public.applications where user_id = ${a.id} and company_name = 'Twice Again'`).toHaveLength(1);
  });

  it("refuses anything that looks like an email body, and saves nothing from that batch", async () => {
    const id = await addApp(a, "Bodyco", "Engineer");
    const ok = ev({ kind: "rejection", company: "Bodyco" });
    for (const summary of ["x".repeat(301), "From: hr@bodyco.test\nSubject: Update", "Hi Sam,\nThanks for applying.\nWe chose others.\nBest,\nHR", "Thanks\n> earlier"]) {
      const r = await call(a, "record_email_events", { events: [ok, ev({ kind: "rejection", company: "Bodyco", summary })] });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error).toMatch(/never stores email bodies/);
    }
    expect((await appRow(id)).status).toBe("applied");
    expect(await sql`select 1 from public.application_events where gmail_message_id = ${ok.gmailMessageId}`).toHaveLength(0);
  });

  it("checks the input (kind, dates, batch size)", async () => {
    expect((await call(a, "record_email_events", { events: [ev({ kind: "ghosted", company: "X" })] })).ok).toBe(false);
    expect((await call(a, "record_email_events", { events: [ev({ kind: "oa", company: "X", receivedAt: "yesterday" })] })).ok).toBe(false);
    expect((await call(a, "record_email_events", { events: Array.from({ length: 101 }, () => ev({ kind: "other", company: "X" })) })).ok).toBe(false);
  });

  it("counts land on the run", async () => {
    const { runId } = await must<{ runId: string }>(a, "start_run", { kind: "tracking" });
    await addApp(a, "Counted", "Engineer");
    await must(a, "record_email_events", { runId, events: [ev({ kind: "rejection", company: "Counted" }), ev({ kind: "other", company: "Nobody" })] });
    const [run] = await sql`select counts from public.runs where id = ${runId}`;
    expect(run!.counts).toMatchObject({ eventsRecorded: 1, statusChanges: 1, unmatched: 1 });
  });
});

describe("isolation between users", () => {
  it("one user's emails never touch another user's applications", async () => {
    const bApp = await addApp(b, "Shared Name Corp", "Software Engineer");
    const r = await must<Res>(a, "record_email_events", { events: [ev({ kind: "rejection", company: "Shared Name Corp", position: "Software Engineer" })] });
    expect(r.results[0]!.result).toBe("unmatched");
    expect((await appRow(bApp)).status).toBe("applied");
    const viaId = await must<Res>(a, "record_email_events", { events: [ev({ kind: "rejection", company: "Shared Name Corp", applicationId: bApp })] });
    expect(viaId.results[0]!.result).toBe("unmatched");
    expect((await appRow(bApp)).status).toBe("applied");
  });

  it("the same message id is fine for two different users", async () => {
    const shared = mid();
    await addApp(b, "Dup Corp", "Engineer");
    await addApp(a, "Dup Corp", "Engineer");
    const ra = await must<Res>(a, "record_email_events", { events: [ev({ gmailMessageId: shared, kind: "oa", company: "Dup Corp" })] });
    const rb = await must<Res>(b, "record_email_events", { events: [ev({ gmailMessageId: shared, kind: "oa", company: "Dup Corp" })] });
    expect(ra.results[0]!.result).toBe("matched");
    expect(rb.results[0]!.result).toBe("matched");
  });

  it("get_applications and aliases are per user", async () => {
    await must(b, "save_company_alias", { alias: "Instagram", company: "Meta" });
    const ga = await must<{ applications: Array<{ company: string }>; aliases: Array<{ alias: string }> }>(a, "get_applications", {});
    expect(ga.applications.some((x) => x.company === "Shared Name Corp")).toBe(false);
    expect(ga.aliases.map((x) => x.alias)).toContain("twitch");
    expect(ga.aliases.map((x) => x.alias)).not.toContain("instagram");
  });
});

describe("get_applications", () => {
  it("returns a compact list and filters by since", async () => {
    const c = await makeUser({ prefix: "m6" });
    await addApp(c, "Old Co", "Engineer", "applied", "2026-01-01");
    await sql`update public.applications set created_at = '2026-01-01', last_activity_at = '2026-01-02' where user_id = ${c.id}`;
    await addApp(c, "New Co", "Engineer", "oa", "2026-12-15");
    const all = await must<{ applications: Array<Record<string, unknown>>; lastTrackingRunAt: unknown }>(c, "get_applications", {});
    expect(all.applications).toHaveLength(2);
    expect(Object.keys(all.applications[0]!).sort()).toEqual(["company", "dateApplied", "id", "lastActivity", "position", "status"]);
    expect(all.lastTrackingRunAt).toBeNull();
    const recent = await must<{ applications: Array<{ company: string }> }>(c, "get_applications", { since: "2026-12-01" });
    expect(recent.applications.map((x) => x.company)).toEqual(["New Co"]);
  });

  it("save_company_alias normalizes and replaces", async () => {
    await must(a, "save_company_alias", { alias: "  AWS Inc. ", company: "Amazon" });
    await must(a, "save_company_alias", { alias: "aws", company: "Amazon.com" });
    const rows = await sql`select alias, company_name from public.company_aliases where user_id = ${a.id} and alias = 'aws'`;
    expect(rows).toEqual([{ alias: "aws", company_name: "Amazon.com" }]);
    expect((await call(a, "save_company_alias", { alias: "Amazon", company: "Amazon Inc" })).ok).toBe(false);
  });
});
