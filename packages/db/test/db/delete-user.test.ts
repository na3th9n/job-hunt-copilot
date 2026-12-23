/**
 * M9 "Delete my data": the app deletes the user's auth.users row (Supabase
 * auth.admin.deleteUser) and relies on every user-owned table cascading from
 * it. These tests prove nothing is left behind, and that nobody else's rows
 * are touched. Run against the local Supabase: `pnpm db:start && pnpm test:db`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY_TABLES, USER_OWNED_TABLES } from "../../src/schema";
import { runMigrations } from "../../src/migrate";
import { TEST_DB_URL, asUser, createUser, deleteUsers, seedRowsFor, sql, type TestUser } from "./helpers";

let A: TestUser, B: TestUser;
let privateCo = "";

/** Every public table that has a user_id column (whatever list it is in). */
async function tablesWithUserId(): Promise<string[]> {
  const rows = await sql`
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'user_id'`;
  return rows.map((r) => r.table_name as string).sort();
}

async function countFor(table: string, userId: string): Promise<number> {
  const [r] = await sql`select count(*)::int as n from ${sql("public." + table)} where user_id = ${userId}`;
  return r!.n as number;
}

beforeAll(async () => {
  await runMigrations(TEST_DB_URL);
  A = await createUser({ allowed: true });
  B = await createUser({ allowed: true });
  await seedRowsFor(A);
  await seedRowsFor(B);
  for (const u of [A, B]) {
    await sql`insert into public.import_keys (user_id, name, prefix, key_hash)
              values (${u.id}, 'test', 'jhc_test', ${"hash-" + u.id})`;
  }
  // A company A added by watching it (M9 watch-list).
  const [c] = await sql`insert into public.companies (name, added_by_user) values (${"Co private " + A.id.slice(0, 8)}, true) returning id`;
  privateCo = c!.id as string;
  await sql`insert into public.user_company_prefs (user_id, company_id) values (${A.id}, ${privateCo})`;
});

afterAll(async () => {
  await sql`delete from public.companies where name like 'Co %'`;
  await deleteUsers([A, B]);
  await sql.end();
});

describe("companies a user added to their watch-list", () => {
  it("only users who watch it can read it", async () => {
    const seenBy = async (u: TestUser) => (await asUser(u, (tx) => tx`select id from public.companies where id = ${privateCo}`)).length;
    expect(await seenBy(A)).toBe(1);
    expect(await seenBy(B)).toBe(0);
  });

  it("unwatching removes a user-added company only when nobody else watches it", async () => {
    const [c] = await sql`insert into public.companies (name, added_by_user) values (${"Co shared-watch " + A.id.slice(0, 8)}, true) returning id`;
    const id = c!.id as string;
    await sql`insert into public.user_company_prefs (user_id, company_id) values (${A.id}, ${id}), (${B.id}, ${id})`;
    const exists = async () => (await sql`select 1 from public.companies where id = ${id}`).length;
    await sql`delete from public.user_company_prefs where user_id = ${A.id} and company_id = ${id}`;
    expect(await exists()).toBe(1);
    await sql`delete from public.user_company_prefs where user_id = ${B.id} and company_id = ${id}`;
    expect(await exists()).toBe(0);
  });

  it("unwatching a shared (not user-added) company keeps it", async () => {
    const [p] = await sql`select company_id from public.user_company_prefs p join public.companies c on c.id = p.company_id
                          where p.user_id = ${B.id} and not c.added_by_user limit 1`;
    const id = p!.company_id as string;
    await sql`delete from public.user_company_prefs where user_id = ${B.id} and company_id = ${id}`;
    expect((await sql`select 1 from public.companies where id = ${id}`).length).toBe(1);
    await sql`insert into public.user_company_prefs (user_id, company_id) values (${B.id}, ${id})`;
  });

  it("shared companies stay readable by everyone allowed", async () => {
    const rows = await asUser(B, (tx) => tx`select id from public.companies where not added_by_user limit 1`);
    expect(rows.length).toBe(1);
  });
});

describe("delete my data", () => {
  it("every table with a user_id is a known user-owned table", async () => {
    const known = new Set<string>([...USER_OWNED_TABLES, ...KEY_TABLES]);
    expect((await tablesWithUserId()).filter((t) => !known.has(t))).toEqual([]);
  });

  it("every foreign key to auth.users cascades on delete", async () => {
    const rows = await sql`
      select c.conrelid::regclass::text as tbl, c.confdeltype as del
      from pg_constraint c
      where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
        and c.connamespace = 'public'::regnamespace`;
    const notCascading = rows.filter((r) => r.del !== "c").map((r) => r.tbl);
    expect(notCascading).toEqual([]);
    // And every user-owned table actually has one (otherwise rows would be orphaned).
    const withFk = new Set(rows.map((r) => (r.tbl as string).replace(/^public\./, "")));
    expect([...USER_OWNED_TABLES, ...KEY_TABLES].filter((t) => !withFk.has(t))).toEqual([]);
  });

  it("before: both users have rows in every user-owned table", async () => {
    for (const t of [...USER_OWNED_TABLES, ...KEY_TABLES]) {
      expect(await countFor(t, A.id), t).toBeGreaterThan(0);
      expect(await countFor(t, B.id), t).toBeGreaterThan(0);
    }
  });

  it("deleting the account leaves nothing behind, and B's data is untouched", async () => {
    const bBefore = Object.fromEntries(await Promise.all((await tablesWithUserId()).map(async (t) => [t, await countFor(t, B.id)] as const)));
    await sql`delete from auth.users where id = ${A.id}`;
    for (const t of await tablesWithUserId()) {
      expect(await countFor(t, A.id), `${t} still has rows`).toBe(0);
      expect(await countFor(t, B.id), `${t} lost B's rows`).toBe(bBefore[t]);
    }
    const [u] = await sql`select count(*)::int as n from auth.users where id = ${A.id}`;
    expect(u!.n).toBe(0);
    // The company only A watched is gone too.
    const [co] = await sql`select count(*)::int as n from public.companies where id = ${privateCo}`;
    expect(co!.n).toBe(0);
  });

  it("the allow-list entry stays (whether they may come back is the admin's call)", async () => {
    const [r] = await sql`select count(*)::int as n from public.allow_list where email = ${A.email}`;
    expect(r!.n).toBe(1);
  });
});
