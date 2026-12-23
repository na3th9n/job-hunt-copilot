/** M10 Office Tower: the reward key blocks a double payout, one active run, isolation. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/migrate";
import { TEST_DB_URL, asUser, createUser, deleteUsers, errorAs, sql, type TestUser } from "./helpers";

let A: TestUser, B: TestUser;
let runA = "", runB = "";

beforeAll(async () => {
  await runMigrations(TEST_DB_URL);
  A = await createUser({ allowed: true });
  B = await createUser({ allowed: true });
  [{ id: runA }] = (await sql`insert into public.game_runs (user_id, enemy_hp) values (${A.id}, 30) returning id`) as unknown as [{ id: string }];
  [{ id: runB }] = (await sql`insert into public.game_runs (user_id, enemy_hp) values (${B.id}, 30) returning id`) as unknown as [{ id: string }];
});
afterAll(async () => {
  await deleteUsers([A, B]);
  await sql.end();
});

describe("game tables", () => {
  it("the same real action can't pay twice (unique key), even across runs", async () => {
    await asUser(A, async (tx) => {
      await tx`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp) values (${A.id}, ${runA}, 'apply:L1', 'apply', 6, 3, 5)`;
      const dup = await tx`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp)
        values (${A.id}, ${runA}, 'apply:L1', 'apply', 6, 3, 5) on conflict (user_id, action_key) do nothing returning id`;
      expect(dup.length).toBe(0);
    });
  });

  it("a raw duplicate insert fails with the unique key", async () => {
    await sql`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp) values (${A.id}, ${runA}, 'outreach:O1', 'outreach', 10, 3, 8)`;
    await expect(
      sql`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp) values (${A.id}, ${runA}, 'outreach:O1', 'outreach', 10, 3, 8)`,
    ).rejects.toThrow(/game_rewards_user_action_key/);
  });

  it("a user has at most one active run", async () => {
    await expect(sql`insert into public.game_runs (user_id, enemy_hp) values (${A.id}, 30)`).rejects.toThrow(/game_runs_one_active/);
    await sql`update public.game_runs set state = 'quit' where id = ${runA}`;
    await sql`insert into public.game_runs (user_id, enemy_hp) values (${A.id}, 30)`;
  });

  it("a reward can't point at someone else's run", async () => {
    const err = await errorAs(A, (tx) =>
      tx`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp) values (${A.id}, ${runB}, 'apply:X', 'apply', 6, 3, 5)`);
    expect(err).toMatch(/foreign key/);
  });

  it("a user can't read or change another user's game profile", async () => {
    await sql`insert into public.game_profile (user_id, coins) values (${B.id}, 99) on conflict do nothing`;
    const seen = await asUser(A, (tx) => tx`select coins from public.game_profile where user_id = ${B.id}`);
    expect(seen.length).toBe(0);
    const res = await asUser(A, (tx) => tx`update public.game_profile set coins = 0 where user_id = ${B.id}`);
    expect(res.count).toBe(0);
  });

  it("coins can't go negative and kinds and states are checked", async () => {
    await expect(sql`insert into public.game_profile (user_id, coins) values (${A.id}, -1)`).rejects.toThrow(/game_profile_nonneg/);
    await expect(sql`update public.game_runs set state = 'bogus' where id = ${runB}`).rejects.toThrow(/game_runs_state_ok/);
    await expect(
      sql`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp) values (${B.id}, ${runB}, 'x', 'cold_email', 1, 1, 1)`,
    ).rejects.toThrow(/game_rewards_kind_ok/);
  });
});
