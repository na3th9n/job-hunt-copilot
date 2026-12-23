import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ENEMIES, RUN_RESUME_HOURS, STARTER_ITEMS, STARTER_SUIT, newRun, type RunState } from "@jhc/core/game";
import type { ProfileDto, RunDto } from "./types";

/* Database access for the game. All queries run as the signed-in user (RLS). */

export type Db = SupabaseClient;

type RunRow = {
  id: string; state: RunDto["state"]; floor: number; enemy_hp: number; morale: number; energy: number;
  combo: number | string; last_card: string | null; warm: unknown; coins_earned: number; xp_earned: number;
  version: number; updated_at: string;
};
export const RUN_COLS = "id, state, floor, enemy_hp, morale, energy, combo, last_card, warm, coins_earned, xp_earned, version, updated_at";
type ProfileRow = { coins: number; xp: number; level: number; suit: string; owned: unknown; desk: unknown; calm_mode: boolean; sound_on: boolean };
export const PROFILE_COLS = "coins, xp, level, suit, owned, desk, calm_mode, sound_on";

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function runDto(r: RunRow): RunDto {
  return {
    id: r.id, state: r.state, floor: r.floor, enemyHp: r.enemy_hp, morale: r.morale, energy: r.energy,
    combo: Number(r.combo), last: (r.last_card as RunDto["last"]) ?? null, warm: strings(r.warm),
    coinsEarned: r.coins_earned, xpEarned: r.xp_earned, version: r.version,
  };
}
export function profileDto(p: ProfileRow): ProfileDto {
  return { coins: p.coins, xp: p.xp, level: p.level, suit: p.suit, owned: strings(p.owned), desk: strings(p.desk), calmMode: p.calm_mode, soundOn: p.sound_on };
}
export const toState = (r: RunDto): RunState => ({ floor: r.floor, enemyHp: r.enemyHp, morale: r.morale, energy: r.energy, combo: r.combo, last: r.last, warm: r.warm });
export const stateColumns = (s: RunState) => ({ floor: s.floor, enemy_hp: s.enemyHp, morale: s.morale, energy: s.energy, combo: s.combo, last_card: s.last, warm: s.warm });

export async function ensureProfile(db: Db, userId: string): Promise<ProfileDto> {
  const { data } = await db.from("game_profile").select(PROFILE_COLS).maybeSingle();
  if (data) return profileDto(data as ProfileRow);
  await db.from("game_profile").upsert(
    { user_id: userId, suit: STARTER_SUIT, owned: [STARTER_SUIT, ...STARTER_ITEMS], desk: [...STARTER_ITEMS] },
    { onConflict: "user_id", ignoreDuplicates: true },
  );
  const { data: again, error } = await db.from("game_profile").select(PROFILE_COLS).single();
  if (error || !again) throw new Error("Couldn't load your game profile.");
  return profileDto(again as ProfileRow);
}

/** The active run, if any. A run untouched for RUN_RESUME_HOURS is ended as "quit" (nothing is lost: coins are banked as earned). */
export async function activeRun(db: Db): Promise<RunDto | null> {
  const { data } = await db.from("game_runs").select(RUN_COLS).eq("state", "active").maybeSingle();
  if (!data) return null;
  const row = data as RunRow;
  if (Date.now() - new Date(row.updated_at).getTime() > RUN_RESUME_HOURS * 3600_000) {
    await db.from("game_runs").update({ state: "quit", ended_at: new Date().toISOString() }).eq("id", row.id).eq("state", "active");
    return null;
  }
  return runDto(row);
}

export async function createRun(db: Db, userId: string): Promise<RunDto> {
  const s = newRun();
  const { data, error } = await db.from("game_runs").insert({ user_id: userId, state: "active", ...stateColumns(s) }).select(RUN_COLS).single();
  if (error || !data) {
    // Another tab started one at the same moment: use that one.
    const existing = await activeRun(db);
    if (existing) return existing;
    throw new Error("Couldn't start a run.");
  }
  return runDto(data as RunRow);
}

/** Adds coins and XP to the profile (never below 0), retrying if another request changed it meanwhile. */
export async function bankReward(db: Db, userId: string, deltaCoins: number, deltaXp: number, levelFor: (xp: number) => number): Promise<{ profile: ProfileDto; leveledUp: boolean }> {
  for (let i = 0; i < 4; i++) {
    const { data } = await db.from("game_profile").select(PROFILE_COLS).single();
    if (!data) throw new Error("No game profile.");
    const p = data as ProfileRow;
    const coins = Math.max(0, p.coins + deltaCoins);
    const xp = Math.max(0, p.xp + deltaXp);
    const level = levelFor(xp);
    const { data: upd } = await db.from("game_profile").update({ coins, xp, level, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("coins", p.coins).eq("xp", p.xp).select(PROFILE_COLS);
    if (upd && upd.length) return { profile: profileDto(upd[0] as ProfileRow), leveledUp: level > p.level };
  }
  throw new Error("The game was busy. Try again.");
}

export const enemyOf = (floor: number) => ENEMIES[Math.min(floor, ENEMIES.length - 1)]!;
