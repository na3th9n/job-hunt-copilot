/** Outreach connector tools against the local Supabase (M8, D20). Made-up data only. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TOOLS } from "../../src/connector";
import { call, cleanup, makeUser, must, sql, type KeyUser } from "./connector-helpers";

let a: KeyUser, b: KeyUser;
let leadA: string;

async function makeLead(user: KeyUser, company: string, role: string) {
  const [l] = await sql`
    insert into public.leads (user_id, company_name, role_title, source, status, dedupe_key)
    values (${user.id}, ${company}, ${role}, 'manual', 'not_applied', ${`${company}|${role}|${Math.random()}`})
    returning id`;
  return l!.id as string;
}

const contact = (over: Record<string, unknown> = {}) => ({
  company: "Acme Robotics",
  name: "Pat Example",
  title: "CTO",
  contactType: "founder",
  sourceUrl: "https://www.ycombinator.com/companies/acme-robotics",
  linkedinUrl: "https://www.linkedin.com/in/pat-example-test",
  ...over,
});

beforeAll(async () => {
  a = await makeUser({ prefix: "m8a" });
  b = await makeUser({ prefix: "m8b" });
  leadA = await makeLead(a, "Acme Robotics", "Software Engineer, New Grad");
});
afterAll(cleanup);

describe("save_contacts", () => {
  it("a contact without a source link is rejected", async () => {
    const noSource: Record<string, unknown> = contact();
    delete noSource.sourceUrl;
    const r = await call(a, "save_contacts", { contacts: [noSource] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/sourceUrl/);
    const [{ n }] = (await sql`select count(*)::int as n from public.contacts where user_id = ${a.id}`) as unknown as [{ n: number }];
    expect(n).toBe(0);
  });

  it("saves contacts unconfirmed, marked as found by the AI, with the lead's company", async () => {
    const res = await must<{ contacts: Array<{ id: string; created: boolean }>; added: number }>(a, "save_contacts", {
      contacts: [contact({ leadId: leadA, notes: "Co-founder per YC page." })],
    });
    expect(res.added).toBe(1);
    const [row] = await sql`select * from public.contacts where id = ${res.contacts[0]!.id}`;
    expect(row!.source).toBe("ai");
    expect(row!.source_url).toBe("https://www.ycombinator.com/companies/acme-robotics");
    expect(row!.confirmed_at).toBeNull();
    expect(row!.user_id).toBe(a.id);
  });

  it("dedupes by normalized company + name (same person, different spacing/case)", async () => {
    const res = await must<{ added: number; alreadyKnown: number; contacts: Array<{ id: string }> }>(a, "save_contacts", {
      contacts: [contact({ company: "  acme robotics ", name: "PAT  example", email: "pat@acme.example" })],
    });
    expect(res.added).toBe(0);
    expect(res.alreadyKnown).toBe(1);
    const rows = await sql`select email from public.contacts where user_id = ${a.id}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe("pat@acme.example"); // fills in a missing field
  });

  it("merges with a contact from the Sheet import (same key)", async () => {
    await sql`insert into public.contacts (user_id, company_name, name, source, dedupe_key) values (${a.id}, 'Globex', 'Sam Sample', 'sheet import', 'globex|sam sample')`;
    const res = await must<{ added: number }>(a, "save_contacts", { contacts: [contact({ company: "Globex", name: "Sam Sample" })] });
    expect(res.added).toBe(0);
    const [row] = await sql`select source, source_url from public.contacts where user_id = ${a.id} and dedupe_key = 'globex|sam sample'`;
    expect(row!.source).toBe("sheet import");
    expect(row!.source_url).toContain("ycombinator.com");
  });

  it("refuses a lead that isn't the user's", async () => {
    const r = await call(b, "save_contacts", { contacts: [contact({ leadId: leadA })] });
    expect(r).toEqual({ ok: false, error: `Lead ${leadA} not found.` });
  });
});

describe("save_outreach_drafts", () => {
  let contactId: string;
  beforeAll(async () => {
    const [c] = await sql`select id from public.contacts where user_id = ${a.id} and dedupe_key = 'acme robotics|pat example'`;
    contactId = c!.id as string;
  });

  it("a connection note over 300 characters is rejected with its length", async () => {
    const r = await call(a, "save_outreach_drafts", { drafts: [{ contactId, leadId: leadA, channel: "linkedin", connectionNote: "a".repeat(342) }] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("342 characters; the limit is 300");
  });

  it("saves a draft as 'drafted' with the lead's role, and flags an unconfirmed contact", async () => {
    const res = await must<{ drafts: Array<{ id: string; result: string; contactConfirmed: boolean }> }>(a, "save_outreach_drafts", {
      drafts: [{ contactId, leadId: leadA, channel: "linkedin", connectionNote: "n".repeat(300), followUpMessage: "Thanks for connecting!" }],
    });
    expect(res.drafts[0]).toMatchObject({ result: "added", contactConfirmed: false });
    const [row] = await sql`select * from public.outreach where id = ${res.drafts[0]!.id}`;
    expect(row).toMatchObject({ status: "drafted", role_title: "Software Engineer, New Grad", lead_id: leadA, date_sent: null });
  });

  it("saving again replaces the draft instead of adding a second row", async () => {
    const res = await must<{ drafts: Array<{ result: string }> }>(a, "save_outreach_drafts", {
      drafts: [{ contactId, leadId: leadA, channel: "linkedin", connectionNote: "Shorter note." }],
    });
    expect(res.drafts[0]!.result).toBe("updated");
    const rows = await sql`select connection_note from public.outreach where user_id = ${a.id} and channel = 'linkedin'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.connection_note).toBe("Shorter note.");
  });

  it("never overwrites a draft the user edited in the app (ready_to_send)", async () => {
    await sql`update public.outreach set status = 'ready_to_send', connection_note = 'My own edit.' where user_id = ${a.id} and channel = 'linkedin'`;
    const res = await must<{ drafts: Array<{ result: string }> }>(a, "save_outreach_drafts", {
      drafts: [{ contactId, leadId: leadA, channel: "linkedin", connectionNote: "AI rewrite" }],
    });
    expect(res.drafts[0]!.result).toBe("unchanged_user_edited");
    const [row] = await sql`select connection_note from public.outreach where user_id = ${a.id} and channel = 'linkedin'`;
    expect(row!.connection_note).toBe("My own edit.");
    await sql`update public.outreach set status = 'drafted', connection_note = 'Shorter note.' where user_id = ${a.id} and channel = 'linkedin'`;
  });

  it("never changes a draft the user marked sent", async () => {
    await sql`update public.outreach set status = 'sent', date_sent = current_date where user_id = ${a.id} and channel = 'linkedin'`;
    const res = await must<{ drafts: Array<{ result: string }> }>(a, "save_outreach_drafts", {
      drafts: [{ contactId, leadId: leadA, channel: "linkedin", connectionNote: "Overwrite?" }],
    });
    expect(res.drafts[0]!.result).toBe("unchanged_already_sent");
    const [row] = await sql`select status, connection_note from public.outreach where user_id = ${a.id} and channel = 'linkedin'`;
    expect(row).toMatchObject({ status: "sent", connection_note: "Shorter note." });
  });

  it("another user can't draft for this user's contact", async () => {
    const r = await call(b, "save_outreach_drafts", { drafts: [{ contactId, channel: "linkedin", connectionNote: "hi" }] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/not found/);
  });
});

describe("get_outreach_context", () => {
  it("returns the lead, known contacts, strategy and limits", async () => {
    const res = await must<{ lead: { company: string }; knownContacts: Array<{ name: string; confirmed: boolean; outreach: unknown[] }>; strategy: string; limits: { connectionNote: number } }>(
      a,
      "get_outreach_context",
      { leadId: leadA },
    );
    expect(res.lead.company).toBe("Acme Robotics");
    expect(res.knownContacts.map((c) => c.name)).toEqual(["Pat Example"]);
    expect(res.knownContacts[0]!.confirmed).toBe(false);
    expect(res.knownContacts[0]!.outreach).toHaveLength(1);
    expect(res.strategy).toMatch(/founder or CTO/);
    expect(res.limits.connectionNote).toBe(300);
  });
  it("works for a company with no lead (networking)", async () => {
    const res = await must<{ lead: null; knownContacts: unknown[] }>(a, "get_outreach_context", { company: "Globex" });
    expect(res.lead).toBeNull();
    expect(res.knownContacts).toHaveLength(1);
  });
  it("isolation: user B sees none of A's contacts or leads", async () => {
    const res = await must<{ knownContacts: unknown[] }>(b, "get_outreach_context", { company: "Acme Robotics" });
    expect(res.knownContacts).toHaveLength(0);
    expect(await call(b, "get_outreach_context", { leadId: leadA })).toEqual({ ok: false, error: "Lead not found." });
  });
  it("finds known contacts when the company is written differently (Acme Robotics, Inc.)", async () => {
    const lead2 = await makeLead(a, "Acme Robotics, Inc.", "Backend Engineer");
    const res = await must<{ knownContacts: Array<{ name: string }> }>(a, "get_outreach_context", { leadId: lead2 });
    expect(res.knownContacts.map((c) => c.name)).toEqual(["Pat Example"]);
  });
  it("the TN setting can switch the reminder off", async () => {
    await sql`insert into public.profiles (user_id, visa_notes, outreach_strategy) values (${a.id}, 'TN-eligible', ${sql.json({ tnReminder: false, followUpBusinessDays: 99 })})
      on conflict (user_id) do update set visa_notes = excluded.visa_notes, outreach_strategy = excluded.outreach_strategy`;
    const r = await must<{ user: { mentionTnEligibility: boolean }; followUpBusinessDays: number }>(a, "get_outreach_context", { company: "Globex" });
    expect(r.user.mentionTnEligibility).toBe(false);
    expect(r.followUpBusinessDays).toBe(5); // out-of-range setting falls back to the default
    await sql`update public.profiles set outreach_strategy = '{}'::jsonb where user_id = ${a.id}`;
  });
  it("mentions TN only when the profile says so", async () => {
    await sql`insert into public.profiles (user_id, visa_notes) values (${a.id}, 'Canadian citizen, TN-eligible') on conflict (user_id) do update set visa_notes = excluded.visa_notes`;
    await sql`insert into public.profiles (user_id, visa_notes) values (${b.id}, 'Canadian citizen') on conflict (user_id) do update set visa_notes = excluded.visa_notes`;
    const ra = await must<{ user: { mentionTnEligibility: boolean } }>(a, "get_outreach_context", { company: "Acme Robotics" });
    const rb = await must<{ user: { mentionTnEligibility: boolean } }>(b, "get_outreach_context", { company: "Acme Robotics" });
    expect(ra.user.mentionTnEligibility).toBe(true);
    expect(rb.user.mentionTnEligibility).toBe(false);
  });
});

describe("outreach queue", () => {
  it("an outreach item is handed out once, and only to its owner", async () => {
    await sql`insert into public.queue_items (user_id, kind, lead_id, payload) values (${a.id}, 'outreach', ${leadA}, ${sql.json({ leadId: leadA })})`;
    await sql`insert into public.queue_items (user_id, kind, payload) values (${a.id}, 'research_company', ${sql.json({ company: "Globex" })})`;
    const other = await must<{ items: unknown[] }>(b, "get_queue", { kinds: ["outreach", "research_company"] });
    expect(other.items).toHaveLength(0);
    const first = await must<{ items: Array<{ id: string; kind: string; lead: { company_name: string } | null }> }>(a, "get_queue", { kinds: ["outreach", "research_company"] });
    expect(first.items.map((i) => i.kind).sort()).toEqual(["outreach", "research_company"]);
    expect(first.items.find((i) => i.kind === "outreach")!.lead!.company_name).toBe("Acme Robotics");
    const second = await must<{ items: unknown[] }>(a, "get_queue", { kinds: ["outreach", "research_company"] });
    expect(second.items).toHaveLength(0);
    for (const i of first.items) await must(a, "finish_queue_item", { id: i.id, status: "done", note: "1 contact, 1 draft" });
    const rows = await sql`select status, result_note from public.queue_items where user_id = ${a.id}`;
    expect(rows.every((r) => r.status === "done")).toBe(true);
  });
});

describe("no outreach tool can send (hard rule)", () => {
  it("fails if an outreach/contact tool name contains send, post or apply", () => {
    const mine = TOOLS.filter((t) => /outreach|contact/.test(t.name));
    expect(mine.length).toBeGreaterThanOrEqual(3);
    for (const t of mine) {
      expect(t.name).not.toMatch(/send|post|apply/i);
      expect(t.description).not.toMatch(/\b(sends?|posts?|applies|apply)\b/i);
    }
  });
});
