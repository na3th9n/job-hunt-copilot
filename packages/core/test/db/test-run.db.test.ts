/** The test-run job against the local Supabase: real `runs` rows, real store. */
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRunStore, executeTestRun } from "../../src";
import { localSupabase } from "./local-supabase";

const local = localSupabase();
const sql = postgres(local.dbUrl, { max: 1, prepare: false });
const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
const userId = randomUUID();

beforeAll(async () => {
  await sql`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at)
            values ('00000000-0000-0000-0000-000000000000', ${userId}, 'authenticated', 'authenticated', ${`job-${userId.slice(0, 8)}@test.local`}, now())`;
});
afterAll(async () => {
  await sql`delete from auth.users where id = ${userId}`;
  await sql.end();
});

async function newRun() {
  const { data, error } = await admin.from("runs").insert({ user_id: userId, type: "test" }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

describe("test-run job (local Supabase)", () => {
  it("fails loudly if the run row doesn't exist", async () => {
    await expect(
      executeTestRun(
        { runId: "00000000-0000-4000-8000-00000000dead", stepSeconds: 0 },
        { store: createSupabaseRunStore(admin), sleep: async () => {} },
      ),
    ).rejects.toThrow(/not found/);
  });

  it("creates a runs row and ends as succeeded", async () => {
    const runId = await newRun();
    await executeTestRun({ runId, stepSeconds: 0 }, { store: createSupabaseRunStore(admin), sleep: async () => {} });
    const [run] = await sql`select status, finished_at, steps, errors from public.runs where id = ${runId}`;
    expect(run!.status).toBe("succeeded");
    expect(run!.finished_at).not.toBeNull();
    expect(run!.steps.every((s: { status: string }) => s.status === "done")).toBe(true);
  });

  it("a forced failure ends as failed with the error saved", async () => {
    const runId = await newRun();
    await executeTestRun(
      { runId, stepSeconds: 0, failAtStep: "Fetch (pretend)" },
      { store: createSupabaseRunStore(admin), sleep: async () => {} },
    );
    const [run] = await sql`select status, errors from public.runs where id = ${runId}`;
    expect(run!.status).toBe("failed");
    expect(run!.errors[0].message).toMatch(/Forced failure/);
  });
});
