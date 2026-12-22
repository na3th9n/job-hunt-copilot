/**
 * Notifications and the morning digest (M7) against the local database, with
 * a fake email sender. Every call passes userId so other users in the shared
 * local database are never touched.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDigests, makeBuildDigests, setDigestSender, type DigestEmail } from "../../src/maintenance/digest";
import { call, cleanup, makeUser, sql, type KeyUser } from "./connector-helpers";

const ENV = { NEXT_PUBLIC_APP_URL: "https://app.example.test" };
const DAY = 86400_000;

function fakeSender() {
  const sent: DigestEmail[] = [];
  return { sent, send: async (e: DigestEmail) => (sent.push(e), { ok: true as const }) };
}
const run = (userId: string, sender: ReturnType<typeof fakeSender>, now = new Date(), sendEmail = true) =>
  makeBuildDigests({ sender: sender.send, env: ENV, sendEmail })(sql, { now, log: () => {}, userId });

const notices = (userId: string, kind?: string) =>
  kind
    ? sql`select * from public.notifications where user_id = ${userId} and kind = ${kind} order by created_at`
    : sql`select * from public.notifications where user_id = ${userId} order by created_at`;

async function addSearch(userId: string) {
  await sql`insert into public.search_configs (user_id, name) values (${userId}, 'Test search')`;
}
async function addRun(userId: string, type: string, at: Date) {
  const [r] = await sql`
    insert into public.runs (user_id, type, status, created_at, started_at, last_activity_at, channel)
    values (${userId}, ${type}, 'succeeded', ${at}, ${at}, ${at}, 'link') returning id`;
  return r!.id as string;
}
async function addLead(userId: string, l: { company: string; role: string; band: number; source?: string; runId?: string | null; score?: number; createdAt?: Date }) {
  await sql`
    insert into public.leads (user_id, company_name, role_title, location, source, apply_url, why, priority_band, score, dedupe_key, run_id, created_at)
    values (${userId}, ${l.company}, ${l.role}, 'Toronto', ${l.source ?? "web"}, ${`https://jobs.example.test/${randomUUID().slice(0, 6)}`},
            ${`Fits: ${l.company}`}, ${l.band}, ${l.score ?? 50}, ${`${l.company}|${l.role}|${randomUUID()}`}, ${l.runId ?? null}, ${l.createdAt ?? new Date()})`;
}
async function addSentOutreach(userId: string, name: string, due: string, status = "sent") {
  const [c] = await sql`
    insert into public.contacts (user_id, company_name, name, source_url)
    values (${userId}, 'Acme', ${name}, 'https://acme.example.test/team') returning id`;
  const [o] = await sql`
    insert into public.outreach (user_id, contact_id, channel, status, date_sent, follow_up_due, role_title)
    values (${userId}, ${c!.id}, 'linkedin', ${status}, ${due}, ${due}, 'Software Engineer') returning id`;
  return o!.id as string;
}

let quiet: KeyUser, busy: KeyUser, other: KeyUser;
beforeAll(async () => {
  [quiet, busy, other] = await Promise.all([makeUser({ prefix: "digest" }), makeUser({ prefix: "digest" }), makeUser({ prefix: "digest" })]);
});
afterAll(cleanup);

describe("quiet day", () => {
  it("no notifications and no email when nothing happened", async () => {
    await addSearch(quiet.id);
    await addRun(quiet.id, "job_search", new Date(Date.now() - 2 * 3600_000));
    const s = fakeSender();
    const counts = await run(quiet.id, s);
    expect(counts.emailsSent).toBe(0);
    expect(s.sent).toHaveLength(0);
    expect(await notices(quiet.id)).toHaveLength(0);
  });

  it("an imported or lower-priority lead doesn't count as news", async () => {
    await addLead(quiet.id, { company: "Imported Co", role: "SWE", band: 1, source: "import" });
    await addLead(quiet.id, { company: "Band Two", role: "SWE", band: 2 });
    const s = fakeSender();
    await run(quiet.id, s, new Date(Date.now() + 1000));
    expect(s.sent).toHaveLength(0);
  });
});

describe("a busy day", () => {
  let runId: string;
  beforeAll(async () => {
    await addSearch(busy.id);
    runId = await addRun(busy.id, "daily", new Date(Date.now() - 30 * 3600_000)); // more than a day ago
    for (const [company, score] of [["Alpha", 90], ["Bravo", 80], ["Charlie", 70], ["Delta", 60]] as const) {
      await addLead(busy.id, { company, role: "Full-stack Engineer", band: 1, runId, score });
    }
  });

  it("adds a new-leads notice (count + top 3), a no-run warning and a follow-up reminder, and emails them once", async () => {
    // Two days ago, so the test passes at any hour in any time zone.
    const today = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10);
    const outreachId = await addSentOutreach(busy.id, "Sam Example", today);
    await addSentOutreach(busy.id, "Not Yet", "2999-01-01");
    await addSentOutreach(busy.id, "Already Replied", today, "replied");
    const s = fakeSender();
    const counts = await run(busy.id, s, new Date(Date.now() + 1000));
    expect(counts).toMatchObject({ newLeadNotices: 1, noRunWarnings: 1, followUpNotices: 1, emailsSent: 1 });

    const [nl] = await notices(busy.id, "new_leads");
    expect(nl!.title).toBe("4 new top-priority leads");
    expect(nl!.body).toContain("Alpha: Full-stack Engineer (Toronto)");
    expect(nl!.body).toContain("Why: Fits: Alpha");
    expect(nl!.body).toContain("Charlie");
    expect(nl!.body).not.toContain("Delta");
    expect(nl!.body).toContain("1 more");
    const [fu] = await notices(busy.id, "follow_up_due");
    expect(fu!.title).toBe("Follow up with Sam Example at Acme");
    expect(fu!.dedupe_key).toContain(outreachId);

    expect(s.sent).toHaveLength(1);
    const email = s.sent[0]!;
    expect(email.to).toBe(busy.email);
    expect(email.subject).toMatch(/2 updates/);
    expect(email.text).toContain("4 new top-priority leads");
    // The email only goes out after a run, so "no run" warnings stay in the app.
    expect(email.text).not.toContain("No run arrived");
    expect(email.text).toContain("Follow up with Sam Example");
    expect(email.text).toContain("https://app.example.test/leads");

    const all = await notices(busy.id);
    expect(all.filter((n) => n.kind !== "no_run").every((n) => n.emailed_at !== null)).toBe(true);
  });

  it("running again the same day adds nothing and sends nothing (once a day, once per row)", async () => {
    const s = fakeSender();
    const counts = await run(busy.id, s, new Date(Date.now() + 2000));
    expect(counts).toMatchObject({ newLeadNotices: 0, noRunWarnings: 0, followUpNotices: 0, emailsSent: 0 });
    expect(s.sent).toHaveLength(0);
    expect(await notices(busy.id, "no_run")).toHaveLength(1);
    expect(await notices(busy.id, "follow_up_due")).toHaveLength(1);
  });

  it("the next day: the no-run warning repeats; the follow-up reminder and old leads don't", async () => {
    const s = fakeSender();
    const counts = await run(busy.id, s, new Date(Date.now() + DAY));
    expect(counts).toMatchObject({ newLeadNotices: 0, noRunWarnings: 1, followUpNotices: 0, emailsSent: 0 });
    expect(await notices(busy.id, "follow_up_due")).toHaveLength(1);
    expect(await notices(busy.id, "no_run")).toHaveLength(2);
  });

  it("a fresh run stops the warning", async () => {
    await addRun(busy.id, "tracking", new Date(Date.now() + 2 * DAY - 3600_000));
    const s = fakeSender();
    const counts = await run(busy.id, s, new Date(Date.now() + 2 * DAY));
    expect(counts.noRunWarnings).toBe(0);
  });

  it("read notifications aren't emailed", async () => {
    await sql`insert into public.notifications (user_id, kind, title) values (${busy.id}, 'status_change', 'Already seen')`;
    await sql`update public.notifications set read_at = now() where user_id = ${busy.id} and title = 'Already seen'`;
    await sql`update public.notifications set emailed_at = now() where user_id = ${busy.id} and emailed_at is null and title <> 'Already seen'`;
    const s = fakeSender();
    await run(busy.id, s, new Date(Date.now() + 3 * DAY));
    expect(s.sent.every((e) => !e.text.includes("Already seen"))).toBe(true);
  });
});

describe("preferences and sending", () => {
  it("digest email off = notifications but no email", async () => {
    const u = await makeUser({ prefix: "digest" });
    await sql`insert into public.profiles (user_id, notification_prefs) values (${u.id}, ${sql.json({ digestEmail: false })})`;
    await addSearch(u.id);
    const s = fakeSender();
    const counts = await run(u.id, s);
    expect(counts.noRunWarnings).toBe(1);
    expect(s.sent).toHaveLength(0);
    const [n] = await notices(u.id, "no_run");
    expect(n!.emailed_at).toBeNull();
  });

  it("sendEmail: false (the Run now button) builds notifications without emailing", async () => {
    const u = await makeUser({ prefix: "digest" });
    await addSearch(u.id);
    const s = fakeSender();
    await run(u.id, s, new Date(), false);
    expect(s.sent).toHaveLength(0);
    expect(await notices(u.id, "no_run")).toHaveLength(1);
  });

  it("no email set up = skipped and logged, never failed, emailed_at stays empty", async () => {
    const u = await makeUser({ prefix: "digest" });
    await addSearch(u.id);
    await sql`insert into public.notifications (user_id, kind, title) values (${u.id}, 'status_change', 'Initech: interview')`;
    const logs: string[] = [];
    const counts = await makeBuildDigests({ sender: null, env: ENV })(sql, { now: new Date(), log: (m) => logs.push(m), userId: u.id });
    expect(counts.emailsSkipped).toBe(1);
    expect(logs.join(" ")).toMatch(/RESEND_API_KEY/);
    const [n] = await notices(u.id, "status_change");
    expect(n!.emailed_at).toBeNull();
  });

  it("a failed send leaves notifications unsent for next time", async () => {
    const u = await makeUser({ prefix: "digest" });
    await addSearch(u.id);
    await sql`insert into public.notifications (user_id, kind, title) values (${u.id}, 'status_change', 'Initech: interview')`;
    const counts = await makeBuildDigests({ sender: async () => ({ ok: false, error: "boom" }), env: ENV })(sql, { now: new Date(), log: () => {}, userId: u.id });
    expect(counts.emailsFailed).toBe(1);
    const [n] = await notices(u.id, "status_change");
    expect(n!.emailed_at).toBeNull();
  });

  it("other users are untouched", async () => {
    await addSearch(other.id);
    await sql`insert into public.notifications (user_id, kind, title) values (${other.id}, 'status_change', 'Other user item')`;
    const s = fakeSender();
    await run(busy.id, s, new Date(Date.now() + 4 * DAY));
    const rows = await notices(other.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.emailed_at).toBeNull();
    expect(s.sent.every((e) => e.to === busy.email)).toBe(true);
  });
});

describe("when the email goes out", () => {
  afterAll(() => setDigestSender(undefined));

  it("the morning cron step builds notifications but never emails", async () => {
    const u = await makeUser({ prefix: "digest" });
    await addSearch(u.id);
    await sql`insert into public.notifications (user_id, kind, title) values (${u.id}, 'status_change', 'Initech: interview')`;
    const s = fakeSender();
    setDigestSender(s.send);
    const counts = await buildDigests(sql, { now: new Date(), log: () => {}, userId: u.id });
    expect(counts.noRunWarnings).toBe(1);
    expect(s.sent).toHaveLength(0);
  });

  it("finishing a daily run through the connector emails the digest right away", async () => {
    const u = await makeUser({ prefix: "digest" });
    await sql`insert into public.notifications (user_id, kind, title) values (${u.id}, 'status_change', 'Initech: moved to interview')`;
    const s = fakeSender();
    setDigestSender(s.send);
    const start = await call(u, "start_run", { kind: "daily" });
    const runId = (start as { result: { runId: string } }).result.runId;
    const fin = await call(u, "finish_run", { runId, summary: "All parts done." });
    expect(fin.ok).toBe(true);
    expect((fin as { result: Record<string, unknown> }).result).toMatchObject({ ok: true, digest: "The app emailed the user their daily summary." });
    expect((fin as { result: Record<string, unknown> }).result).not.toHaveProperty("dailyRunFinished");
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]!.to).toBe(u.email);
    expect(s.sent[0]!.text).toContain("Initech: moved to interview");
  });

  it("finishing any other run (job search, tracking) sends nothing", async () => {
    const u = await makeUser({ prefix: "digest" });
    await sql`insert into public.notifications (user_id, kind, title) values (${u.id}, 'status_change', 'Initech: moved to interview')`;
    const s = fakeSender();
    setDigestSender(s.send);
    for (const kind of ["job_search", "tracking"]) {
      const start = await call(u, "start_run", { kind });
      const runId = (start as { result: { runId: string } }).result.runId;
      const fin = await call(u, "finish_run", { runId, summary: "done" });
      expect((fin as { result: Record<string, unknown> }).result).not.toHaveProperty("digest");
    }
    expect(s.sent).toHaveLength(0);
  });

  it("a daily run with nothing new sends no email", async () => {
    const u = await makeUser({ prefix: "digest" });
    const s = fakeSender();
    setDigestSender(s.send);
    const start = await call(u, "start_run", { kind: "daily" });
    const fin = await call(u, "finish_run", { runId: (start as { result: { runId: string } }).result.runId, summary: "quiet" });
    expect((fin as { result: Record<string, unknown> }).result).toMatchObject({ digest: "Nothing new to email the user today." });
    expect(s.sent).toHaveLength(0);
  });
});
