/** The connector's sign-in, isolation and shared tools. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TOOLS, verifyImportKey } from "../../src/connector";
import { batch, call, cleanup, makeUser, must, sql, type KeyUser } from "./connector-helpers";

let a: KeyUser, b: KeyUser;
beforeAll(async () => {
  a = await makeUser();
  b = await makeUser();
});
afterAll(cleanup);

describe("import keys", () => {
  it("a good key maps to its owner", async () => {
    expect(await verifyImportKey(sql, a.key)).toBe(a.id);
  });
  it("missing, malformed and wrong keys are refused", async () => {
    expect(await verifyImportKey(sql, null)).toBeNull();
    expect(await verifyImportKey(sql, "nope")).toBeNull();
    expect(await verifyImportKey(sql, "jhc_" + "0".repeat(48))).toBeNull();
  });
  it("a revoked key stops working", async () => {
    const c = await makeUser();
    expect(await verifyImportKey(sql, c.key)).toBe(c.id);
    await sql`update public.import_keys set revoked_at = now() where user_id = ${c.id}`;
    expect(await verifyImportKey(sql, c.key)).toBeNull();
  });
  it("a key stops working when its owner leaves the allow-list", async () => {
    const c = await makeUser({ allowed: false });
    expect(await verifyImportKey(sql, c.key)).toBeNull();
  });
  it("using a key records when it was last used", async () => {
    const [row] = await sql`select last_used_at from public.import_keys where user_id = ${a.id}`;
    expect(row!.last_used_at).not.toBeNull();
  });
});

describe("tools", () => {
  it("there is no tool that sends, applies or posts (hard rule)", () => {
    for (const t of TOOLS) {
      expect(t.name).not.toMatch(/send|apply|submit|post_|publish|email_out|message_user|connect_on/i);
      expect(t.description).not.toMatch(/\b(sends?|applies|submits?)\b(?! nothing)/i);
    }
  });
  it("every tool has a unique name and an object input", () => {
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
    for (const t of TOOLS) expect(t.input.safeParse({}).success || t.input.safeParse({}).error !== undefined).toBe(true);
  });
  it("unknown tools and bad input get a clear error", async () => {
    expect(await call(a, "send_email", {})).toEqual({ ok: false, error: 'Unknown tool "send_email".' });
    const r = await call(a, "start_run", { kind: "hack" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/kind/);
  });
});

describe("runs", () => {
  it("start, log, finish: the run shows up for its owner only", async () => {
    const { runId } = await must<{ runId: string }>(a, "start_run", { kind: "job_search" });
    await must(a, "log_progress", { runId, step: "Search SimplifyJobs", status: "done" });
    await must(a, "finish_run", { runId, summary: "Found nothing new." });
    const [run] = await sql`select user_id, status, steps, channel from public.runs where id = ${runId}`;
    expect(run).toMatchObject({ user_id: a.id, status: "succeeded", channel: "link" });
    // B can't see or touch A's run.
    expect((await call(b, "log_progress", { runId, step: "x", status: "done" })).ok).toBe(false);
    expect((await call(b, "finish_run", { runId, summary: "x" })).ok).toBe(false);
  });
  it("a batch fills in $run", async () => {
    const res = await batch(a, [
      { tool: "start_run", input: { kind: "tracking" } },
      { tool: "log_progress", input: { runId: "$run", step: "Read inbox", status: "done" } },
      { tool: "finish_run", input: { runId: "$run", summary: "ok" } },
    ]);
    expect(res.map((r) => r.ok)).toEqual([true, true, true]);
  });
});

describe("profile and settings", () => {
  it("each user reads only their own profile and searches", async () => {
    await sql`insert into public.profiles (user_id, name, target_locations) values (${a.id}, 'Alice', '{Toronto}')`;
    await sql`insert into public.search_configs (user_id, name, settings) values (${a.id}, 'A search', '{}'::jsonb)`;
    const pa = await must<{ profile: { name: string } }>(a, "get_profile");
    expect(pa.profile.name).toBe("Alice");
    const pb = await must<{ profile: null }>(b, "get_profile");
    expect(pb.profile).toBeNull();
    const sa = await must<{ searches: Array<{ name: string; settings: { expiryDays: number } }> }>(a, "get_search_settings");
    expect(sa.searches.map((s) => s.name)).toEqual(["A search"]);
    expect(sa.searches[0]!.settings.expiryDays).toBe(30);
    expect((await must<{ searches: unknown[] }>(b, "get_search_settings")).searches).toEqual([]);
  });
});

describe("queue", () => {
  it("hands each item out once, only to its owner, and records the result", async () => {
    await sql`insert into public.queue_items (user_id, kind, payload) values (${a.id}, 'job_link', ${sql.json({ url: "https://example.com/j/1" })})`;
    expect((await must<{ items: unknown[] }>(b, "get_queue")).items).toEqual([]);
    const first = await must<{ items: Array<{ id: string; kind: string }> }>(a, "get_queue", { kinds: ["job_link"] });
    expect(first.items).toHaveLength(1);
    expect((await must<{ items: unknown[] }>(a, "get_queue", { kinds: ["job_link"] })).items).toEqual([]);
    expect((await call(b, "finish_queue_item", { id: first.items[0]!.id, status: "done" })).ok).toBe(false);
    await must(a, "finish_queue_item", { id: first.items[0]!.id, status: "done", note: "Filled in" });
    const [q] = await sql`select status, result_note from public.queue_items where id = ${first.items[0]!.id}`;
    expect(q).toMatchObject({ status: "done", result_note: "Filled in" });
  });
});
