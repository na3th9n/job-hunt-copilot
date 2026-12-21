/**
 * Helpers for connector tests: make allow-listed users with import keys in the
 * local Supabase, and call tools exactly as the web app does (as the key's
 * owner, so RLS applies). Each test file should call cleanup() in afterAll.
 */
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { callBatch, callTool, runAsUser, verifyImportKey, type Channel } from "../../src/connector";
import { localSupabase } from "./local-supabase";

const local = localSupabase();
export const sql = postgres(local.dbUrl, { max: 2, prepare: false, onnotice: () => {} });
const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });

export type KeyUser = { id: string; email: string; key: string };
const made: KeyUser[] = [];

/** An allow-listed user with a fresh import key (allowed: false = not on the allow-list). */
export async function makeUser(opts: { allowed?: boolean; prefix?: string } = {}): Promise<KeyUser> {
  const email = `${opts.prefix ?? "conn"}-${randomUUID().slice(0, 8)}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: `pw-${randomUUID()}`, email_confirm: true });
  if (error) throw error;
  await sql`insert into public.allow_list (email) values (${email})`;
  const key = await runAsUser(sql, data.user.id, async (tx) => (await tx`select public.create_import_key('test') as k`)[0]!.k as string);
  if (opts.allowed === false) await sql`delete from public.allow_list where email = ${email}`;
  const u = { id: data.user.id, email, key };
  made.push(u);
  return u;
}

/** Calls a tool the way the import link does: key → owner → tool. */
export async function call(user: KeyUser, tool: string, input: unknown = {}, channel: Channel = "link") {
  const userId = await verifyImportKey(sql, user.key);
  if (!userId) return { ok: false as const, error: "bad key" };
  return callTool(sql, userId, channel, tool, input);
}

/** Like call(), but throws on error and returns the result. */
export async function must<T = Record<string, unknown>>(user: KeyUser, tool: string, input: unknown = {}): Promise<T> {
  const r = await call(user, tool, input);
  if (!r.ok) throw new Error(`${tool}: ${r.error}`);
  return r.result as T;
}

export async function batch(user: KeyUser, calls: Array<{ tool: string; input?: unknown }>) {
  return callBatch(sql, user.id, "upload", calls);
}

export async function cleanup() {
  for (const u of made) {
    await admin.auth.admin.deleteUser(u.id);
    await sql`delete from public.allow_list where email = ${u.email}`;
  }
  made.length = 0;
  await sql.end();
}
