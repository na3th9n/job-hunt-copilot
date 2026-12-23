"use server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  OUTREACH_DAILY_CAP, applyQuality, clockedOutPenalty, contactWarmth, endTurn, followUpQuality, isDeskItem, isSuit,
  levelFor, playCard, seededRandom, shopPrice, type CardKind,
} from "@jhc/core/game";
import { companyKey } from "../companies/group";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RUN_COLS, activeRun, bankReward, createRun, ensureProfile, profileDto, PROFILE_COLS, runDto, stateColumns, toState } from "./game-db";
import { loadGame, outreachPlayedToday, utcToday } from "./load";
import type { GameStateDto, PlayResult, ProfileDto, RunDto } from "./types";

/**
 * Office Tower server actions (M10, D24). They run as the signed-in user (RLS).
 * Nothing here sends, applies or calls an AI: a card only scores after the user did the
 * real thing with the app's own actions, and the server re-checks the real record.
 */

const Id = z.uuid();
const rng = () => seededRandom(randomInt(0, 2 ** 31));
type Err = { error: string };

/** Everything the Play screen needs (also used to refresh it). */
export async function refreshGame(): Promise<GameStateDto> {
  return loadGame();
}

export async function startRun(): Promise<{ run: RunDto } | Err> {
  const user = await getCurrentUser();
  const db = await createClient();
  const existing = await activeRun(db);
  if (existing) return { run: existing };
  try {
    return { run: await createRun(db, user.id) };
  } catch {
    return { error: "Couldn't start a run." };
  }
}

export async function quitRun(): Promise<{ ok: true } | Err> {
  await getCurrentUser();
  const db = await createClient();
  const { error } = await db.from("game_runs").update({ state: "quit", ended_at: new Date().toISOString() }).eq("state", "active");
  return error ? { error: "Couldn't end the run." } : { ok: true };
}

/**
 * Scores a card AFTER the user did the real action. Checks the real record, pays once per
 * real action (unique key), then updates the run. Returns the new run, profile and result.
 */
export async function claimCard(input: { kind: CardKind; refId: string; quietDays?: number }): Promise<{ run: RunDto; profile: ProfileDto; result: PlayResult; outreachToday: number } | { already: true } | { capped: true } | Err> {
  const kind = z.enum(["apply", "outreach", "followup"]).safeParse(input.kind);
  if (!kind.success || !Id.safeParse(input.refId).success) return { error: "Unknown card." };
  const user = await getCurrentUser();
  const db = await createClient();
  const run = await activeRun(db);
  if (!run) return { error: "No run in progress. Start one first." };
  if (run.energy < 1) return { error: "Out of energy. Clock out of turn to refill." };

  const today = utcToday();
  const recentFloor = new Date(Date.parse(`${today}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);
  let actionKey: string, quality: number, company: string;

  if (kind.data === "apply") {
    const { data: lead } = await db.from("leads").select("id, status, status_changed_at, company_name, priority_band").eq("id", input.refId).maybeSingle();
    if (!lead) return { error: "That lead isn't there any more." };
    if (lead.status !== "applied") return { error: "That lead isn't marked applied yet." };
    if (Date.now() - new Date(lead.status_changed_at).getTime() > 36 * 3600_000) return { error: "That lead was marked applied a while ago." };
    actionKey = `apply:${lead.id}`;
    quality = applyQuality(lead.priority_band);
    company = companyKey(lead.company_name);
  } else {
    const { data: o } = await db.from("outreach").select("id, status, date_sent, lead_id, contact_id").eq("id", input.refId).maybeSingle();
    if (!o) return { error: "That outreach row isn't there any more." };
    if (o.status !== "sent" || !o.date_sent || o.date_sent < recentFloor) return { error: "That message isn't marked sent today." };
    const { data: c } = await db.from("contacts").select("company_name, contact_type").eq("id", o.contact_id).maybeSingle();
    let name = c?.company_name as string | null | undefined;
    if (!name && o.lead_id) name = ((await db.from("leads").select("company_name").eq("id", o.lead_id).maybeSingle()).data?.company_name as string | undefined) ?? null;
    company = companyKey(name);
    if (kind.data === "outreach") {
      actionKey = `outreach:${o.id}`;
      quality = contactWarmth(c?.contact_type).mult;
      if ((await outreachPlayedToday(db)) >= OUTREACH_DAILY_CAP) return { capped: true };
    } else {
      actionKey = `followup:${o.id}:${o.date_sent}`;
      const quiet = Number.isFinite(input.quietDays) ? Math.min(60, Math.max(0, Math.round(input.quietDays as number))) : 0;
      quality = followUpQuality(quiet);
    }
  }

  const play = playCard(toState(run), { kind: kind.data, quality, company }, rng());

  // Pay once per real action: the unique key rejects a replay or a second tab.
  const { error: dup } = await db.from("game_rewards").insert({ user_id: user.id, run_id: run.id, action_key: actionKey, kind: kind.data, damage: play.damage, coins: play.coins, xp: play.xp });
  if (dup) return dup.code === "23505" ? { already: true } : { error: "Couldn't record the reward." };

  const ended = play.runWon;
  const { data: upd } = await db
    .from("game_runs")
    .update({
      ...stateColumns(play.state),
      coins_earned: run.coinsEarned + play.coins,
      xp_earned: run.xpEarned + play.xp,
      version: run.version + 1,
      updated_at: new Date().toISOString(),
      ...(ended ? { state: "won", ended_at: new Date().toISOString() } : {}),
    })
    .eq("id", run.id)
    .eq("state", "active")
    .eq("version", run.version)
    .select(RUN_COLS);
  if (!upd || !upd.length) {
    await db.from("game_rewards").delete().eq("action_key", actionKey);
    return { error: "The game was busy. Try again." };
  }
  const { profile, leveledUp } = await bankReward(db, user.id, play.coins, play.xp, levelFor);
  return {
    run: runDto(upd[0] as Parameters<typeof runDto>[0]),
    profile,
    outreachToday: await outreachPlayedToday(db),
    result: { kind: kind.data, damage: play.damage, notes: play.notes, crit: play.crit, referral: play.referral, floorCleared: play.floorCleared, runWon: play.runWon, coins: play.coins, xp: play.xp, leveledUp },
  };
}

/** "Clock out of turn": the enemy hits Morale, energy refills. Morale 0 ends the run (keeps 90% of its coins). */
export async function endTurnAction(): Promise<{ run: RunDto; profile: ProfileDto; moraleLost: number; clockedOut: boolean } | Err> {
  const user = await getCurrentUser();
  const db = await createClient();
  const run = await activeRun(db);
  if (!run) return { error: "No run in progress." };
  const t = endTurn(toState(run), rng());
  const { data: upd } = await db
    .from("game_runs")
    .update({
      ...stateColumns(t.state),
      version: run.version + 1,
      updated_at: new Date().toISOString(),
      ...(t.clockedOut ? { state: "clocked_out", ended_at: new Date().toISOString() } : {}),
    })
    .eq("id", run.id)
    .eq("state", "active")
    .eq("version", run.version)
    .select(RUN_COLS);
  if (!upd || !upd.length) return { error: "The game was busy. Try again." };
  const newRun = runDto(upd[0] as Parameters<typeof runDto>[0]);
  const { profile } = t.clockedOut ? await bankReward(db, user.id, -clockedOutPenalty(run.coinsEarned), 0, levelFor) : { profile: await ensureProfile(db, user.id) };
  return { run: newRun, profile, moraleLost: t.moraleLost, clockedOut: t.clockedOut };
}

// ---------- Your office (cosmetic shop) ----------

const Key = z.string().min(1).max(30);

export async function buyItem(key: string): Promise<{ profile: ProfileDto } | Err> {
  const k = Key.safeParse(key);
  const price = k.success ? shopPrice(k.data) : null;
  if (!k.success || price == null) return { error: "Unknown item." };
  const user = await getCurrentUser();
  const db = await createClient();
  const p = await ensureProfile(db, user.id);
  if (p.owned.includes(k.data)) return { profile: p };
  if (p.coins < price) return { error: "Not enough coins yet." };
  const { data } = await db
    .from("game_profile")
    .update({ coins: p.coins - price, owned: [...p.owned, k.data], ...(isSuit(k.data) ? { suit: k.data } : { desk: [...p.desk, k.data] }), updated_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("coins", p.coins)
    .select(PROFILE_COLS);
  if (!data?.length) return { error: "The game was busy. Try again." };
  return { profile: profileDto(data[0] as Parameters<typeof profileDto>[0]) };
}

export async function wearSuit(key: string): Promise<{ profile: ProfileDto } | Err> {
  const k = Key.safeParse(key);
  if (!k.success || !isSuit(k.data)) return { error: "Unknown suit." };
  const user = await getCurrentUser();
  const db = await createClient();
  const p = await ensureProfile(db, user.id);
  if (!p.owned.includes(k.data)) return { error: "You don't own that yet." };
  const { data } = await db.from("game_profile").update({ suit: k.data, updated_at: new Date().toISOString() }).eq("user_id", user.id).select(PROFILE_COLS);
  return data?.length ? { profile: profileDto(data[0] as Parameters<typeof profileDto>[0]) } : { error: "Couldn't save." };
}

export async function toggleDesk(key: string): Promise<{ profile: ProfileDto } | Err> {
  const k = Key.safeParse(key);
  if (!k.success || !isDeskItem(k.data)) return { error: "Unknown item." };
  const user = await getCurrentUser();
  const db = await createClient();
  const p = await ensureProfile(db, user.id);
  if (!p.owned.includes(k.data)) return { error: "You don't own that yet." };
  const desk = p.desk.includes(k.data) ? p.desk.filter((x) => x !== k.data) : [...p.desk, k.data];
  const { data } = await db.from("game_profile").update({ desk, updated_at: new Date().toISOString() }).eq("user_id", user.id).select(PROFILE_COLS);
  return data?.length ? { profile: profileDto(data[0] as Parameters<typeof profileDto>[0]) } : { error: "Couldn't save." };
}

export async function savePrefs(prefs: { calmMode?: boolean; soundOn?: boolean }): Promise<{ profile: ProfileDto } | Err> {
  const parsed = z.object({ calmMode: z.boolean().optional(), soundOn: z.boolean().optional() }).safeParse(prefs);
  if (!parsed.success) return { error: "Bad settings." };
  const user = await getCurrentUser();
  const db = await createClient();
  await ensureProfile(db, user.id);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.calmMode !== undefined) patch.calm_mode = parsed.data.calmMode;
  if (parsed.data.soundOn !== undefined) patch.sound_on = parsed.data.soundOn;
  const { data } = await db.from("game_profile").update(patch).eq("user_id", user.id).select(PROFILE_COLS);
  return data?.length ? { profile: profileDto(data[0] as Parameters<typeof profileDto>[0]) } : { error: "Couldn't save." };
}

