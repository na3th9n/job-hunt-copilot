/**
 * The Sheet importer against the local Supabase, acting as real signed-in
 * users (so Row Level Security applies exactly as in the app).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commitImport, parseApplications, parseLeads, parseOutreach, previewImport } from "../../src";
import { localSupabase } from "./local-supabase";

const local = localSupabase();
const sql = postgres(local.dbUrl, { max: 1, prepare: false, onnotice: () => {} });
const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
const fixture = (name: string) =>
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures", name), "utf8");

type Signed = { id: string; email: string; db: SupabaseClient };
const users: Signed[] = [];

async function signedInUser(allowed: boolean): Promise<Signed> {
  const email = `import-${randomUUID().slice(0, 8)}@test.local`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  if (allowed) await sql`insert into public.allow_list (email) values (${email})`;
  const db = createClient(local.url, local.publishableKey, { auth: { persistSession: false } });
  const { error: e2 } = await db.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  const u = { id: data.user.id, email, db };
  users.push(u);
  return u;
}

let a: Signed;
let b: Signed;
let outsider: Signed;

beforeAll(async () => {
  a = await signedInUser(true);
  b = await signedInUser(true);
  outsider = await signedInUser(false);
});
afterAll(async () => {
  for (const u of users) {
    await admin.auth.admin.deleteUser(u.id);
    await sql`delete from public.allow_list where email = ${u.email}`;
  }
  await sql.end();
});

const count = async (table: string, userId: string) =>
  Number((await sql`select count(*)::int as n from ${sql(table)} where user_id = ${userId}`)[0]!.n);

describe("Sheet import (local Supabase, as signed-in users)", () => {
  it("imports all three tabs, and importing again adds nothing", async () => {
    const apps = parseApplications(fixture("jobs.csv"));
    const leads = parseLeads(fixture("leads.csv"));
    const outreach = parseOutreach(fixture("outreach.csv"));

    const first = [
      await commitImport(a.db, a.id, apps),
      await commitImport(a.db, a.id, leads),
      await commitImport(a.db, a.id, outreach),
    ];
    expect(first.map((r) => r.inserted)).toEqual([apps.rows.length, leads.rows.length, outreach.rows.length]);
    expect(await count("applications", a.id)).toBe(5);
    expect(await count("leads", a.id)).toBe(4);
    expect(await count("outreach", a.id)).toBe(3);
    expect(await count("contacts", a.id)).toBe(3);

    // Second time: the preview says nothing is new, and nothing is added.
    const again = await previewImport(a.db, a.id, apps);
    expect(again).toMatchObject({ new: 0, alreadyImported: 5 });
    const second = [
      await commitImport(a.db, a.id, apps),
      await commitImport(a.db, a.id, leads),
      await commitImport(a.db, a.id, outreach),
    ];
    expect(second.map((r) => r.inserted)).toEqual([0, 0, 0]);
    expect(await count("applications", a.id)).toBe(5);
    expect(await count("leads", a.id)).toBe(4);
    expect(await count("outreach", a.id)).toBe(3);
    expect(await count("contacts", a.id)).toBe(3);
  });

  it("stores the details correctly", async () => {
    const [lead] = await sql`select * from leads where user_id = ${a.id} and role_title = 'Software Engineer New Grad'`;
    expect(lead).toMatchObject({ source: "import", priority_band: 1, status: "not_applied", company_name: "Acme Robotics" });
    expect(lead!.notes).toMatchObject({ what: "robots for warehouses" });
    expect(lead!.notes_raw).toContain("WHAT:");

    const [app] = await sql`select * from applications where user_id = ${a.id} and company_name = 'Initech'`;
    expect(app).toMatchObject({ status: "referred", position: "Full-Stack Engineer" });

    // Outreach about "Acme / Software Engineer New Grad" links to that lead (no matching application).
    const [o] = await sql`
      select o.*, c.name, c.company_name as contact_company from outreach o join contacts c on c.id = o.contact_id
      where o.user_id = ${a.id} and c.name = 'Jordan Example'`;
    expect(o).toMatchObject({ connection_note: "Hi Jordan", follow_up_message: "Thanks for connecting", contact_company: "Acme Robotics" });
    expect(o!.lead_id).toBe(lead!.id);
  });

  it("edits made in the app survive a re-import", async () => {
    await a.db.from("applications").update({ notes: "edited in app" }).eq("user_id", a.id).eq("company_name", "Initech");
    await commitImport(a.db, a.id, parseApplications(fixture("jobs.csv")));
    const [app] = await sql`select notes from applications where user_id = ${a.id} and company_name = 'Initech'`;
    expect(app!.notes).toBe("edited in app");
  });

  it("each user has their own copy: B importing the same file gets all rows as new", async () => {
    const apps = parseApplications(fixture("jobs.csv"));
    expect(await previewImport(b.db, b.id, apps)).toMatchObject({ new: 5, alreadyImported: 0 });
    expect((await commitImport(b.db, b.id, apps)).inserted).toBe(5);
    expect(await count("applications", a.id)).toBe(5);
  });

  it("a user can't import into another user's account", async () => {
    await expect(commitImport(a.db, b.id, parseLeads(fixture("leads.csv")))).rejects.toThrow(/row-level security/i);
    expect(await count("leads", b.id)).toBe(0);
  });

  it("a signed-in user who isn't on the allow-list can't import", async () => {
    await expect(commitImport(outsider.db, outsider.id, parseLeads(fixture("leads.csv")))).rejects.toThrow(/row-level security/i);
    expect(await count("leads", outsider.id)).toBe(0);
  });
});
