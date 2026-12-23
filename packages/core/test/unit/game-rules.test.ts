import { describe, expect, it } from "vitest";
import {
  ENEMIES, ENERGY_PER_TURN, OUTREACH_DAILY_CAP, applyQuality, clockedOutPenalty, computeDamage, contactWarmth, endTurn,
  followUpQuality, levelFor, newRun, nextCombo, playCard, rewardFor, seededRandom, shopPrice,
} from "../../src/game/rules";

const never = () => 0.99; // never crits
const always = () => 0; // always crits
const hr = ENEMIES[0]!, intern = ENEMIES[1]!, manager = ENEMIES[3]!, ceo = ENEMIES[4]!;
const base = { quality: 1, combo: 1, repeat: false, referral: false, crit: false };

describe("damage", () => {
  it("base damage: Apply 6, Outreach 10, Follow-up 8", () => {
    expect(computeDamage({ ...base, kind: "apply", enemy: intern }).damage).toBe(6);
    expect(computeDamage({ ...base, kind: "outreach", enemy: intern }).damage).toBe(10);
    expect(computeDamage({ ...base, kind: "followup", enemy: intern }).damage).toBe(8);
  });
  it("HR takes half from Apply and 1.5x from Outreach", () => {
    expect(computeDamage({ ...base, kind: "apply", enemy: hr }).damage).toBe(3);
    expect(computeDamage({ ...base, kind: "outreach", enemy: hr }).damage).toBe(15);
  });
  it("Manager is weak to Follow-up and resists Outreach", () => {
    expect(computeDamage({ ...base, kind: "followup", enemy: manager }).damage).toBe(12);
    expect(computeDamage({ ...base, kind: "outreach", enemy: manager }).damage).toBe(7);
  });
  it("repeat penalty x0.7", () => {
    expect(computeDamage({ ...base, kind: "outreach", enemy: intern, repeat: true }).damage).toBe(7);
  });
  it("Referral x1.5 is named in the notes", () => {
    const r = computeDamage({ ...base, kind: "apply", enemy: intern, referral: true });
    expect(r.damage).toBe(9);
    expect(r.notes).toContain("Referral x1.5");
  });
  it("crit x1.5", () => {
    expect(computeDamage({ ...base, kind: "outreach", enemy: intern, crit: true }).damage).toBe(15);
  });
  it("CEO shield x0.6 until the combo reaches 1.5", () => {
    expect(computeDamage({ ...base, kind: "outreach", enemy: ceo, combo: 1.25 }).damage).toBe(8);
    expect(computeDamage({ ...base, kind: "outreach", enemy: ceo, combo: 1.5 }).damage).toBe(15);
  });
  it("always at least 1", () => {
    expect(computeDamage({ ...base, kind: "apply", enemy: hr, quality: 0.1 }).damage).toBe(1);
  });
});

describe("combo", () => {
  it("grows 0.25 for each different card, caps at 2, holds on repeats", () => {
    expect(nextCombo(1, null, "apply")).toBe(1);
    expect(nextCombo(1, "apply", "outreach")).toBe(1.25);
    expect(nextCombo(1.25, "outreach", "outreach")).toBe(1.25);
    expect(nextCombo(1.75, "apply", "followup")).toBe(2);
    expect(nextCombo(2, "apply", "followup")).toBe(2);
  });
});

describe("quality", () => {
  it("apply uses the score band", () => {
    expect([applyQuality(1), applyQuality(2), applyQuality(3), applyQuality(null)]).toEqual([1.5, 1.2, 0.8, 1]);
  });
  it("outreach uses warmth", () => {
    expect(contactWarmth("friend").mult).toBe(1.5);
    expect(contactWarmth("recruiter").mult).toBe(1.2);
    expect(contactWarmth("other").label).toBe("Cold");
  });
  it("follow-up uses days quiet", () => {
    expect([followUpQuality(2), followUpQuality(5), followUpQuality(12)]).toEqual([1, 1.2, 1.5]);
  });
});

describe("playCard", () => {
  it("Outreach to a company, then Apply there, gives Referral x1.5", () => {
    let s = newRun();
    s = { ...s, floor: 1, enemyHp: 100 }; // Intern: no traits
    const a = playCard(s, { kind: "outreach", quality: 1, company: "acme" }, never);
    expect(a.state.warm).toEqual(["acme"]);
    const b = playCard(a.state, { kind: "apply", quality: 1, company: "acme" }, never);
    expect(b.referral).toBe(true);
    expect(b.notes).toContain("Referral x1.5");
    const c = playCard(a.state, { kind: "apply", quality: 1, company: "other" }, never);
    expect(c.referral).toBe(false);
  });
  it("spends energy, builds combo, and refuses at 0 energy", () => {
    const s = { ...newRun(), floor: 1, enemyHp: 100 };
    const a = playCard(s, { kind: "apply", quality: 1, company: "x" }, never);
    expect(a.state.energy).toBe(ENERGY_PER_TURN - 1);
    const b = playCard(a.state, { kind: "outreach", quality: 1, company: "y" }, never);
    expect(b.state.combo).toBe(1.25);
    expect(() => playCard({ ...b.state, energy: 0 }, { kind: "apply", quality: 1, company: "z" }, never)).toThrow();
  });
  it("crit comes from the injected random", () => {
    const s = { ...newRun(), floor: 1, enemyHp: 100 };
    expect(playCard(s, { kind: "outreach", quality: 1, company: "x" }, always).crit).toBe(true);
    expect(playCard(s, { kind: "outreach", quality: 1, company: "x" }, never).crit).toBe(false);
    const r1 = seededRandom(42), r2 = seededRandom(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);
  });
  it("clearing a floor moves up, refills energy and resets the combo", () => {
    const s = { ...newRun(), enemyHp: 1, combo: 1.5, last: "apply" as const };
    const r = playCard(s, { kind: "outreach", quality: 1, company: "x" }, never);
    expect(r.floorCleared).toBe(true);
    expect(r.state).toMatchObject({ floor: 1, enemyHp: ENEMIES[1]!.hp, energy: 3, combo: 1, last: null });
    expect(r.coins).toBe(3 + 15);
  });
  it("clearing the CEO floor wins the run", () => {
    const s = { ...newRun(), floor: 4, enemyHp: 1 };
    const r = playCard(s, { kind: "apply", quality: 1, company: "x" }, never);
    expect(r.runWon).toBe(true);
    expect(r.coins).toBe(3 + 15 + 50);
  });
});

describe("morale and rewards", () => {
  it("clocking out of a turn costs 8-12 Morale and refills energy", () => {
    const s = { ...newRun(), energy: 0, combo: 1.5, last: "apply" as const };
    const lo = endTurn(s, () => 0), hi = endTurn(s, () => 0.99);
    expect(lo.moraleLost).toBe(8);
    expect(hi.moraleLost).toBe(12);
    expect(lo.state).toMatchObject({ energy: 3, combo: 1, last: null });
  });
  it("Morale 0 means clocked out, keeping 90% of the run's coins", () => {
    const r = endTurn({ ...newRun(), morale: 5 }, never);
    expect(r.clockedOut).toBe(true);
    expect(r.state.morale).toBe(0);
    expect(clockedOutPenalty(100)).toBe(10);
    expect(clockedOutPenalty(7)).toBe(1);
  });
  it("coin, XP and level numbers", () => {
    expect(rewardFor(10, false, false)).toEqual({ coins: 3, xp: 8 });
    expect(rewardFor(10, true, false)).toEqual({ coins: 18, xp: 18 });
    expect(rewardFor(10, true, true)).toEqual({ coins: 68, xp: 48 });
    expect([levelFor(0), levelFor(99), levelFor(100), levelFor(250)]).toEqual([1, 1, 2, 3]);
  });
  it("shop and caps", () => {
    expect(shopPrice("gold")).toBe(300);
    expect(shopPrice("nope")).toBeNull();
    expect(OUTREACH_DAILY_CAP).toBeGreaterThan(0);
  });
});
