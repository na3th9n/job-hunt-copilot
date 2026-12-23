import postgres from "postgres";
import { randomUUID } from "node:crypto";

/** Local Supabase in Docker only. Refuses anything that isn't localhost. */
export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const host = new URL(TEST_DB_URL).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  throw new Error(`DB tests only run against a local database, not ${host}`);
}

export const sql = postgres(TEST_DB_URL, { max: 4, prepare: false, onnotice: () => {} });

export type TestUser = { id: string; email: string };

export async function createUser(opts: { allowed: boolean; confirmed?: boolean }): Promise<TestUser> {
  const id = randomUUID();
  const email = `rls-${id.slice(0, 8)}@test.local`;
  await sql`
    insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email},
            ${opts.confirmed === false ? null : new Date()}, '{}'::jsonb, '{}'::jsonb, now(), now())`;
  if (opts.allowed) await sql`insert into public.allow_list (email) values (${email})`;
  return { id, email };
}

export async function deleteUsers(users: TestUser[]) {
  const ids = users.map((u) => u.id);
  const emails = users.map((u) => u.email);
  await sql`delete from auth.users where id = any(${ids}::uuid[])`;
  await sql`delete from public.allow_list where email = any(${emails}::text[])`;
}

class Rollback extends Error {}

/**
 * Runs `fn` as `user` the way PostgREST does: role `authenticated` plus JWT
 * claims, inside a transaction that is always rolled back.
 * Pass `null` to act as the anonymous (signed-out) role.
 */
export async function asUser<T>(user: TestUser | null, fn: (tx: postgres.TransactionSql) => Promise<T>) {
  let result: T | undefined;
  try {
    await sql.begin(async (tx) => {
      const claims = user
        ? { sub: user.id, email: user.email, role: "authenticated", aud: "authenticated" }
        : { role: "anon" };
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
      await tx.unsafe(`set local role ${user ? "authenticated" : "anon"}`);
      result = await fn(tx);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return result as T;
}

/** Like asUser, but returns the Postgres error message (or null if it succeeded). */
export async function errorAs(user: TestUser | null, fn: (tx: postgres.TransactionSql) => Promise<unknown>) {
  try {
    await asUser(user, fn);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/**
 * Inserts one row in every user-owned table for `user` (as the server, bypassing RLS).
 * Returns the ids so tests can target them.
 */
export async function seedRowsFor(user: TestUser) {
  const u = user.id;
  const [company] = await sql`insert into public.companies (name) values (${"Co " + u.slice(0, 8)}) returning id`;
  const companyId = company!.id as string;
  const [run] = await sql`insert into public.runs (user_id, type) values (${u}, 'test') returning id`;
  const [lead] = await sql`
    insert into public.leads (user_id, company_name, role_title, source, dedupe_key)
    values (${u}, 'Acme', 'SWE', 'manual', ${"acme|swe|" + u}) returning id`;
  const [app] = await sql`
    insert into public.applications (user_id, company_name, position, lead_id)
    values (${u}, 'Acme', 'SWE', ${lead!.id}) returning id`;
  const [contact] = await sql`insert into public.contacts (user_id, name) values (${u}, 'A Person') returning id`;
  const [config] = await sql`insert into public.search_configs (user_id, name) values (${u}, 'Default') returning id`;
  await sql`insert into public.tracks (user_id, key, label) values (${u}, 'fullstack', 'Full-stack')`;
  await sql`insert into public.profiles (user_id, name) values (${u}, 'Test')`;
  await sql`insert into public.user_company_prefs (user_id, company_id) values (${u}, ${companyId})`;
  await sql`insert into public.application_events (user_id, application_id, type, occurred_at)
            values (${u}, ${app!.id}, 'manual', now())`;
  await sql`insert into public.outreach (user_id, contact_id, lead_id, channel) values (${u}, ${contact!.id}, ${lead!.id}, 'linkedin')`;
  await sql`insert into public.source_cursors (user_id, source) values (${u}, 'simplify')`;
  await sql`insert into public.search_config_versions (user_id, search_config_id, version, settings)
            values (${u}, ${config!.id}, 1, '{}'::jsonb)`;
  await sql`insert into public.filtered_out (user_id, run_id, source, reason) values (${u}, ${run!.id}, 'simplify', 'test')`;
  await sql`insert into public.queue_items (user_id, kind, payload, lead_id) values (${u}, 'outreach', '{}'::jsonb, ${lead!.id})`;
  await sql`insert into public.postings (user_id, source, external_id, company_name, title, url)
            values (${u}, 'greenhouse', ${"p-" + u}, 'Acme', 'SWE', 'https://example.com/job')`;
  await sql`insert into public.notifications (user_id, kind, title) values (${u}, 'new_leads', 'Test')`;
  await sql`insert into public.inbox_items (user_id, gmail_message_id, received_at, summary, application_id)
            values (${u}, ${"m-" + u}, now(), 'Recruiter asks for times', ${app!.id})`;
  await sql`insert into public.company_aliases (user_id, alias, company_name) values (${u}, 'twitch', 'Amazon')`;
  const [gameRun] = await sql`insert into public.game_runs (user_id, enemy_hp) values (${u}, 30) returning id`;
  await sql`insert into public.game_profile (user_id) values (${u})`;
  await sql`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp)
            values (${u}, ${gameRun!.id}, ${"apply:" + u}, 'apply', 6, 3, 5)`;
  await sql`insert into public.import_keys (user_id, name, prefix, key_hash)
            values (${u}, 'Seed key', 'jhc_seed', ${"seedhash-" + u})`;
  return {
    companyId,
    runId: run!.id as string,
    leadId: lead!.id as string,
    applicationId: app!.id as string,
    contactId: contact!.id as string,
    configId: config!.id as string,
    gameRunId: gameRun!.id as string,
  };
}
