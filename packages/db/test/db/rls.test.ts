/**
 * RLS isolation tests (M1's most important tests). Run against the local
 * Supabase in Docker: `pnpm db:start && pnpm test:db`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY_TABLES, SHARED_READ_TABLES, USER_OWNED_TABLES } from "../../src/schema";
import { runMigrations } from "../../src/migrate";
import { TEST_DB_URL, asUser, createUser, deleteUsers, errorAs, seedRowsFor, sql, type TestUser } from "./helpers";

let A: TestUser, B: TestUser, outsider: TestUser, unconfirmed: TestUser;
let aIds: Awaited<ReturnType<typeof seedRowsFor>>;
let bIds: Awaited<ReturnType<typeof seedRowsFor>>;

beforeAll(async () => {
  await runMigrations(TEST_DB_URL);
  A = await createUser({ allowed: true });
  B = await createUser({ allowed: true });
  outsider = await createUser({ allowed: false });
  unconfirmed = await createUser({ allowed: true, confirmed: false });
  aIds = await seedRowsFor(A);
  bIds = await seedRowsFor(B);
  await seedRowsFor(outsider);
});

afterAll(async () => {
  await sql`delete from public.companies where name like 'Co %'`;
  await deleteUsers([A, B, outsider, unconfirmed]);
  await sql.end();
});

describe("schema", () => {
  it("migrations can be re-run on an up-to-date database", async () => {
    await expect(runMigrations(TEST_DB_URL)).resolves.toBeUndefined();
  });

  it("every table in public has RLS switched on", async () => {
    const rows = await sql`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`;
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("every table is classified (owned, server-only, shared or allow-list)", async () => {
    const rows = await sql`select tablename from pg_tables where schemaname = 'public'`;
    const known = new Set<string>([
      ...USER_OWNED_TABLES,
      ...KEY_TABLES,
      ...SHARED_READ_TABLES,
      "allow_list",
    ]);
    const unknown = rows.map((r) => r.tablename as string).filter((t) => !known.has(t));
    expect(unknown, "new table: add it to a list in schema.ts and give it RLS").toEqual([]);
  });

  it("every user-owned table has an owner policy", async () => {
    const rows = await sql`select tablename from pg_policies where schemaname = 'public' and policyname like '%_owner'`;
    const withPolicy = new Set(rows.map((r) => r.tablename));
    expect(USER_OWNED_TABLES.filter((t) => !withPolicy.has(t))).toEqual([]);
  });
});

describe.each(USER_OWNED_TABLES)("user-owned table %s", (table) => {
  it("A reads only A's rows", async () => {
    const rows = await asUser(A, (tx) => tx`select user_id from ${tx("public." + table)}`);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([A.id]));
  });

  it("B reads only B's rows", async () => {
    const rows = await asUser(B, (tx) => tx`select user_id from ${tx("public." + table)}`);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([B.id]));
  });

  it("A can't update B's rows", async () => {
    const res = await asUser(A, (tx) =>
      tx`update ${tx("public." + table)} set user_id = user_id where user_id = ${B.id}`,
    );
    expect(res.count).toBe(0);
  });

  it("A can't delete B's rows", async () => {
    const res = await asUser(A, (tx) => tx`delete from ${tx("public." + table)} where user_id = ${B.id}`);
    expect(res.count).toBe(0);
    const left = await sql`select count(*)::int as n from ${sql("public." + table)} where user_id = ${B.id}`;
    expect(left[0]!.n).toBeGreaterThan(0);
  });

  it("A can't move a row to B", async () => {
    const err = await errorAs(A, (tx) =>
      tx`update ${tx("public." + table)} set user_id = ${B.id} where user_id = ${A.id}`,
    );
    expect(err).toMatch(/row-level security/);
  });

  it("a user who isn't on the allow-list sees nothing, not even their own rows", async () => {
    const rows = await asUser(outsider, (tx) => tx`select 1 from ${tx("public." + table)}`);
    expect(rows.length).toBe(0);
  });

  it("signed-out (anon) sees nothing", async () => {
    const err = await errorAs(null, (tx) => tx`select 1 from ${tx("public." + table)}`);
    if (err === null) {
      const rows = await asUser(null, (tx) => tx`select 1 from ${tx("public." + table)}`);
      expect(rows.length).toBe(0);
    } else {
      expect(err).toMatch(/permission denied/);
    }
  });
});

describe("writes", () => {
  it("A can insert and update their own rows", async () => {
    const n = await asUser(A, async (tx) => {
      await tx`insert into public.contacts (user_id, name) values (${A.id}, 'New')`;
      const res = await tx`update public.contacts set title = 'Eng' where user_id = ${A.id}`;
      return res.count;
    });
    expect(n).toBeGreaterThan(0);
  });

  it("A can't insert a row owned by B", async () => {
    const err = await errorAs(A, (tx) => tx`insert into public.contacts (user_id, name) values (${B.id}, 'x')`);
    expect(err).toMatch(/row-level security/);
  });

  it("A can't attach their row to B's lead (composite foreign key)", async () => {
    const err = await errorAs(A, (tx) =>
      tx`insert into public.applications (user_id, company_name, position, lead_id)
         values (${A.id}, 'Acme', 'SWE', ${bIds.leadId})`,
    );
    expect(err).toMatch(/foreign key/);
  });

  it("A can't attach an event to B's application", async () => {
    const err = await errorAs(A, (tx) =>
      tx`insert into public.application_events (user_id, application_id, type, occurred_at)
         values (${A.id}, ${bIds.applicationId}, 'manual', now())`,
    );
    expect(err).toMatch(/foreign key/);
  });

  it("an outsider can't insert even their own rows", async () => {
    const err = await errorAs(outsider, (tx) =>
      tx`insert into public.contacts (user_id, name) values (${outsider.id}, 'x')`,
    );
    expect(err).toMatch(/row-level security/);
  });
});

describe("allow-list", () => {
  it("is_allowed() is true for allowed users and false otherwise", async () => {
    const check = (u: TestUser) => asUser(u, async (tx) => (await tx`select public.is_allowed() as ok`)[0]!.ok);
    expect(await check(A)).toBe(true);
    expect(await check(outsider)).toBe(false);
  });

  it("my_access() answers allowed + admin in one call, only about the caller (M2)", async () => {
    const check = (u: TestUser | null) => asUser(u, async (tx) => (await tx`select public.my_access() as a`)[0]!.a);
    expect(await check(A)).toEqual({ allowed: true, admin: false });
    expect(await check(outsider)).toEqual({ allowed: false, admin: false });
    expect(await check(unconfirmed)).toEqual({ allowed: false, admin: false });
    await sql`update public.allow_list set is_admin = true where email = ${B.email}`;
    expect(await check(B)).toEqual({ allowed: true, admin: true });
    await sql`update public.allow_list set is_admin = false where email = ${B.email}`;
    expect(await errorAs(null, (tx) => tx`select public.my_access()`)).toMatch(/permission denied/);
  });

  it("re-import keys are unique per user, not across users (M2)", async () => {
    const insert = (u: TestUser) => sql`
      insert into public.applications (user_id, company_name, position, dedupe_key) values (${u.id}, 'Same', 'Role', 'same|role|')`;
    await insert(A);
    await insert(B);
    await expect(insert(A)).rejects.toThrow(/applications_user_dedupe_key/);
    await sql`delete from public.applications where dedupe_key = 'same|role|'`;
  });

  it("an allow-listed email that isn't confirmed gets no access", async () => {
    await sql`insert into public.contacts (user_id, name) values (${unconfirmed.id}, 'x')`;
    const rows = await asUser(unconfirmed, (tx) => tx`select 1 from public.contacts`);
    expect(rows.length).toBe(0);
  });

  it("users see only their own allow-list entry and can't add to it", async () => {
    const rows = await asUser(A, (tx) => tx`select email from public.allow_list`);
    expect(rows.map((r) => r.email)).toEqual([A.email]);
    const err = await errorAs(A, (tx) => tx`insert into public.allow_list (email) values ('x@test.local')`);
    expect(err).toMatch(/row-level security/);
  });
});

describe("server-only and shared tables", () => {
  it("the old plan's tables are gone (D16)", async () => {
    const rows = await sql`select tablename from pg_tables where schemaname = 'public' and tablename in ('gmail_tokens', 'extension_sites')`;
    expect(rows).toEqual([]);
  });

  it("companies are readable by allowed users, not by outsiders", async () => {
    const forA = await asUser(A, (tx) => tx`select id from public.companies where id = ${bIds.companyId}`);
    expect(forA.length).toBe(1);
    const forOutsider = await asUser(outsider, (tx) => tx`select id from public.companies`);
    expect(forOutsider.length).toBe(0);
  });

  it("users can't write companies or statuses", async () => {
    expect(await errorAs(A, (tx) => tx`insert into public.companies (name) values ('x')`)).toMatch(
      /row-level security/,
    );
    const res = await asUser(A, (tx) => tx`update public.companies set name = 'hacked' where id = ${aIds.companyId}`);
    expect(res.count).toBe(0);
    const res2 = await asUser(A, (tx) => tx`delete from public.application_statuses`);
    expect(res2.count).toBe(0);
  });

  it("application statuses are seeded as data", async () => {
    const rows = await asUser(A, (tx) => tx`select key from public.application_statuses`);
    expect(rows.length).toBeGreaterThanOrEqual(13);
  });
});

describe("import keys (M3)", () => {
  it("creating a key returns it once and stores only its hash and prefix", async () => {
    await asUser(A, async (tx) => {
      const key = (await tx`select public.create_import_key('Laptop') as k`)[0]!.k as string;
      expect(key).toMatch(/^jhc_[0-9a-f]{48}$/);
      await tx.unsafe("reset role");
      const [row] = await tx`select prefix, key_hash from public.import_keys where user_id = ${A.id} and name = 'Laptop'`;
      expect(row!.prefix).toBe(key.slice(0, 12));
      const [hashed] = await tx`select encode(extensions.digest(${key}, 'sha256'), 'hex') as h`;
      expect(row!.key_hash).toBe(hashed!.h);
      expect(JSON.stringify(await tx`select * from public.import_keys`)).not.toContain(key);
    });
  });

  it("the owner can't read the hash", async () => {
    expect(await errorAs(A, (tx) => tx`select key_hash from public.import_keys`)).toMatch(/permission denied/);
    const rows = await asUser(A, (tx) => tx`select id, name, prefix from public.import_keys`);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("each user sees only their own keys", async () => {
    const rows = await asUser(B, (tx) => tx`select user_id from public.import_keys`);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([B.id]));
  });

  it("keys can't be inserted, updated or deleted directly", async () => {
    expect(
      await errorAs(A, (tx) => tx`insert into public.import_keys (user_id, name, prefix, key_hash) values (${A.id}, 'x', 'x', 'x')`),
    ).toMatch(/permission denied/);
    expect(await errorAs(A, (tx) => tx`update public.import_keys set revoked_at = null`)).toMatch(/permission denied/);
    expect(await errorAs(A, (tx) => tx`delete from public.import_keys`)).toMatch(/permission denied/);
  });

  it("only the owner can revoke a key", async () => {
    const [b] = await sql`select id from public.import_keys where user_id = ${B.id} limit 1`;
    const byA = await asUser(A, async (tx) => (await tx`select public.revoke_import_key(${b!.id}) as ok`)[0]!.ok);
    expect(byA).toBe(false);
    await asUser(B, async (tx) => {
      expect((await tx`select public.revoke_import_key(${b!.id}) as ok`)[0]!.ok).toBe(true);
      const [row] = await tx`select revoked_at from public.import_keys where id = ${b!.id}`;
      expect(row!.revoked_at).not.toBeNull();
      expect((await tx`select public.revoke_import_key(${b!.id}) as ok`)[0]!.ok).toBe(false);
    });
  });

  it("outsiders and signed-out visitors can't create keys", async () => {
    expect(await errorAs(outsider, (tx) => tx`select public.create_import_key('x')`)).toMatch(/not allowed/);
    expect(await errorAs(null, (tx) => tx`select public.create_import_key('x')`)).toMatch(/permission denied/);
  });

  it("a key needs a name", async () => {
    expect(await errorAs(A, (tx) => tx`select public.create_import_key('  ')`)).toMatch(/name/);
  });
});

describe("search config versions (M3)", () => {
  it("every save keeps a version, and restoring brings old settings back", async () => {
    await asUser(A, async (tx) => {
      const [created] = await tx`select public.save_search_config(null, 'NYC', ${tx.json({ weights: { location: 2 } })}) as id`;
      const id = created!.id as string;
      await tx`select public.save_search_config(${id}, 'NYC', ${tx.json({ weights: { location: 9 } })})`;
      const versions = await tx`select version, settings from public.search_config_versions where search_config_id = ${id} order by version`;
      expect(versions.map((v) => v.version)).toEqual([1, 2]);
      const old = versions[0]!.settings as { name: string; settings: unknown };
      await tx`select public.save_search_config(${id}, ${old.name}, ${tx.json(old.settings as never)})`;
      const [cfg] = await tx`select version, settings from public.search_configs where id = ${id}`;
      expect(cfg!.version).toBe(3);
      expect(cfg!.settings).toEqual({ weights: { location: 2 } });
    });
  });

  it("B can't save over A's search", async () => {
    const [a] = await sql`select id from public.search_configs where user_id = ${A.id} limit 1`;
    expect(await errorAs(B, (tx) => tx`select public.save_search_config(${a!.id}, 'hijack', '{}'::jsonb)`)).toMatch(/not found/);
  });
});
