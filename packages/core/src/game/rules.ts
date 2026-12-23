/**
 * Office Tower rules (M10, D24). Pure functions, no UI, no database, no AI.
 * Every balance number lives in this file so it is easy to tune and test.
 * The game never sends or applies anything: a card only "plays" after the user
 * did the real thing in the app and the real record changed.
 */

export type CardKind = "apply" | "outreach" | "followup";
export const CARD_KINDS: readonly CardKind[] = ["apply", "outreach", "followup"];

// ---------- Tuning numbers ----------

export const BASE_DAMAGE: Record<CardKind, number> = { apply: 6, outreach: 10, followup: 8 };
export const ENERGY_PER_TURN = 3;
export const MORALE_MAX = 100;
/** Enemy attack when you clock out of a turn: Morale loss is MIN + random(0..SPREAD-1). */
export const ENEMY_HIT_MIN = 8;
export const ENEMY_HIT_SPREAD = 5;
export const COMBO_STEP = 0.25;
export const COMBO_MAX = 2;
export const REPEAT_PENALTY = 0.7;
export const REFERRAL_MULT = 1.5;
export const CRIT_CHANCE = 1 / 6;
export const CRIT_MULT = 1.5;
export const SHIELD_MULT = 0.6;
export const SHIELD_BREAKS_AT_COMBO = 1.5;
/** Outreach cards that can be played per day (volume is not the goal). */
export const OUTREACH_DAILY_CAP = 5;
/** Share of this run's coins kept when Morale hits 0. */
export const CLOCKED_OUT_KEEP = 0.9;
/** An unfinished run can be resumed for this long. */
export const RUN_RESUME_HOURS = 12;
export const XP_PER_LEVEL = 100;

export const COINS_PER_HIT = 3;
export const COINS_FLOOR_CLEAR = 15;
export const COINS_RUN_WON = 50;
export const XP_FLOOR_CLEAR = 10;
export const XP_RUN_WON = 30;
export const XP_DAMAGE_SHARE = 0.8;

// ---------- Enemies ----------

export type Enemy = {
  key: string;
  name: string;
  hp: number;
  /** Damage multiplier per card kind (1 = no effect). */
  traits: Record<CardKind, number>;
  shield: boolean;
  intent: string;
  info: string;
  stamp: string;
  joke: string;
};

export const ENEMIES: readonly Enemy[] = [
  { key: "hr", name: "HR Gatekeeper", hp: 30, traits: { apply: 0.5, outreach: 1.5, followup: 1 }, shield: false, intent: "Winds up a DENIED stamp", info: "Resists generic Apply. Weak to Outreach.", stamp: "DENIED", joke: "Smile never changes." },
  { key: "intern", name: "Intern", hp: 28, traits: { apply: 1, outreach: 1, followup: 1 }, shield: false, intent: "Offers you 9 coffees", info: "Easy. No weakness.", stamp: "QUIT", joke: "One eye twitching." },
  { key: "recruiter", name: "Recruiter", hp: 36, traits: { apply: 1.3, outreach: 1, followup: 0.7 }, shield: false, intent: "Says: quick call?", info: "Weak to Apply. Resists Follow-up.", stamp: "GHOSTED", joke: 'Only speaks in "quick call?"' },
  { key: "manager", name: "Manager", hp: 46, traits: { apply: 1, outreach: 0.7, followup: 1.5 }, shield: false, intent: "Schedules a meeting about meetings", info: "Weak to Follow-up. Resists Outreach.", stamp: "RESCHEDULED", joke: "Has 14 calendar invites for arms." },
  { key: "ceo", name: "CEO", hp: 60, traits: { apply: 1, outreach: 1, followup: 1 }, shield: true, intent: "Reads the stock ticker out loud", info: "Shield: take 0.6x until your combo hits 1.5x.", stamp: "YOU'RE HIRED", joke: "Huge desk, tiny head." },
];
export const FLOORS = ENEMIES.length;

// ---------- Quality (how good the real item is) ----------

/** Apply: the lead's existing score band (1 best). */
export function applyQuality(band: number | null | undefined): number {
  if (band === 1) return 1.5;
  if (band === 2) return 1.2;
  if (band === 3) return 0.8;
  return 1;
}

/** Outreach: contact warmth, from the contact type. */
export function contactWarmth(contactType: string | null | undefined): { label: "Warm" | "Direct" | "Cold"; mult: number } {
  if (contactType === "friend" || contactType === "alum_engineer") return { label: "Warm", mult: 1.5 };
  if (contactType === "hiring_manager" || contactType === "recruiter" || contactType === "founder") return { label: "Direct", mult: 1.2 };
  return { label: "Cold", mult: 1 };
}

/** Follow-up: days since the message went out. */
export function followUpQuality(daysQuiet: number): number {
  if (daysQuiet >= 10) return 1.5;
  if (daysQuiet >= 5) return 1.2;
  return 1;
}

// ---------- Run state ----------

export type RunState = {
  floor: number; // 0-based
  enemyHp: number;
  morale: number;
  energy: number;
  combo: number;
  last: CardKind | null;
  /** Normalized company keys you reached out to in this run (Referral). */
  warm: string[];
};

export function newRun(): RunState {
  return { floor: 0, enemyHp: ENEMIES[0]!.hp, morale: MORALE_MAX, energy: ENERGY_PER_TURN, combo: 1, last: null, warm: [] };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Combo goes up by one step each time the card type differs from the last; same type keeps it. */
export function nextCombo(combo: number, last: CardKind | null, kind: CardKind): number {
  if (last && last !== kind) return Math.min(COMBO_MAX, round2(combo + COMBO_STEP));
  return combo;
}

export type DamageInput = {
  kind: CardKind;
  quality: number;
  enemy: Enemy;
  /** Combo after this card counts. */
  combo: number;
  repeat: boolean;
  referral: boolean;
  crit: boolean;
};

export function computeDamage(i: DamageInput): { damage: number; notes: string[] } {
  const notes: string[] = [];
  let trait = i.enemy.traits[i.kind];
  if (trait > 1) notes.push(`weak x${trait}`);
  if (trait < 1) notes.push(`resisted x${trait}`);
  if (i.enemy.shield && i.combo < SHIELD_BREAKS_AT_COMBO) {
    trait *= SHIELD_MULT;
    notes.push(`shield x${SHIELD_MULT}`);
  }
  if (i.referral) notes.push(`Referral x${REFERRAL_MULT}`);
  if (i.repeat) notes.push(`repeat x${REPEAT_PENALTY}`);
  if (i.combo > 1) notes.push(`combo x${i.combo}`);
  if (i.crit) notes.push("CRIT");
  const raw =
    BASE_DAMAGE[i.kind] * i.quality * trait * i.combo * (i.repeat ? REPEAT_PENALTY : 1) * (i.referral ? REFERRAL_MULT : 1) * (i.crit ? CRIT_MULT : 1);
  return { damage: Math.max(1, Math.round(raw)), notes };
}

/** Deterministic random numbers (0 to <1) from a seed, so crits are testable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type PlayInput = { kind: CardKind; quality: number; company: string };
export type PlayResult = {
  state: RunState;
  damage: number;
  notes: string[];
  crit: boolean;
  referral: boolean;
  floorCleared: boolean;
  runWon: boolean;
  coins: number;
  xp: number;
};

/** Plays one card. `company` must already be normalized (see companyKey in the web app). */
export function playCard(state: RunState, input: PlayInput, rand: () => number): PlayResult {
  if (state.energy < 1) throw new Error("Out of energy");
  const enemy = ENEMIES[state.floor]!;
  const combo = nextCombo(state.combo, state.last, input.kind);
  const referral = input.kind === "apply" && input.company !== "" && state.warm.includes(input.company);
  const crit = rand() < CRIT_CHANCE;
  const { damage, notes } = computeDamage({ kind: input.kind, quality: input.quality, enemy, combo, repeat: state.last === input.kind, referral, crit });
  const warm = input.kind === "outreach" && input.company && !state.warm.includes(input.company) ? [...state.warm, input.company] : state.warm;
  const hp = Math.max(0, state.enemyHp - damage);
  let next: RunState = { ...state, enemyHp: hp, energy: state.energy - 1, combo, last: input.kind, warm };
  const floorCleared = hp === 0;
  const runWon = floorCleared && state.floor >= FLOORS - 1;
  if (floorCleared && !runWon) {
    const f = state.floor + 1;
    next = { ...next, floor: f, enemyHp: ENEMIES[f]!.hp, energy: ENERGY_PER_TURN, combo: 1, last: null };
  }
  const reward = rewardFor(damage, floorCleared, runWon);
  return { state: next, damage, notes, crit, referral, floorCleared, runWon, ...reward };
}

export function rewardFor(damage: number, floorCleared: boolean, runWon: boolean): { coins: number; xp: number } {
  return {
    coins: COINS_PER_HIT + (floorCleared ? COINS_FLOOR_CLEAR : 0) + (runWon ? COINS_RUN_WON : 0),
    xp: Math.round(damage * XP_DAMAGE_SHARE) + (floorCleared ? XP_FLOOR_CLEAR : 0) + (runWon ? XP_RUN_WON : 0),
  };
}

/** "Clock out of turn": the enemy hits your Morale, energy refills, combo resets. */
export function endTurn(state: RunState, rand: () => number): { state: RunState; moraleLost: number; clockedOut: boolean } {
  const lost = ENEMY_HIT_MIN + Math.floor(rand() * ENEMY_HIT_SPREAD);
  const morale = Math.max(0, state.morale - lost);
  return { state: { ...state, morale, energy: ENERGY_PER_TURN, combo: 1, last: null }, moraleLost: lost, clockedOut: morale <= 0 };
}

/** Coins taken back when you clock out early (you keep 90% of this run's coins). */
export function clockedOutPenalty(runCoins: number): number {
  return runCoins - Math.floor(runCoins * CLOCKED_OUT_KEEP);
}

export const levelFor = (xp: number) => 1 + Math.floor(Math.max(0, xp) / XP_PER_LEVEL);

/** Level progress, 0 to 100. */
export const levelProgress = (xp: number) => Math.max(0, xp) % XP_PER_LEVEL;

// ---------- Cosmetic shop (prices in coins; nothing changes the rules) ----------

export const SUITS = [
  { key: "hoodie", name: "Hoodie", price: 0 },
  { key: "navy", name: "Navy suit", price: 80 },
  { key: "red", name: "Red power suit", price: 120 },
  { key: "gold", name: "Gold suit", price: 300 },
] as const;
export const DESK_ITEMS = [
  { key: "monitor", name: "Monitor", price: 60 },
  { key: "plant", name: "Desk plant", price: 40 },
  { key: "mug", name: "Coffee mug", price: 20 },
  { key: "lamp", name: "Gold lamp", price: 50 },
  { key: "trophy", name: "Trophy", price: 200 },
] as const;
export const STARTER_SUIT = "hoodie";
export const STARTER_ITEMS: readonly string[] = ["monitor", "plant"];

export function shopPrice(key: string): number | null {
  const s = SUITS.find((x) => x.key === key) ?? DESK_ITEMS.find((x) => x.key === key);
  return s ? s.price : null;
}
export const isSuit = (key: string) => SUITS.some((s) => s.key === key);
export const isDeskItem = (key: string) => DESK_ITEMS.some((s) => s.key === key);
