/** The weighted score (spec §4.2, D4): maths, recency, missing factors, bands. */
import { DEFAULT_WEIGHTS, SCORE_FACTORS } from "@jhc/shared";
import { describe, expect, it } from "vitest";
import { bandFor, computeScore, recencyFromPostedAt } from "../../src/scoring";

const now = new Date("2026-12-21T12:00:00Z");
const all = (v: number) => Object.fromEntries(SCORE_FACTORS.map((f) => [f, v]));

describe("computeScore", () => {
  it("all factors 1 → 100, band 1; all 0 → 0, band 3", () => {
    expect(computeScore({ factors: all(1) }).score).toBe(100);
    expect(computeScore({ factors: all(1) }).band).toBe(1);
    expect(computeScore({ factors: all(0) }).score).toBe(0);
    expect(computeScore({ factors: all(0) }).band).toBe(3);
  });

  it("is Σ weight·factor / Σ weight × 100 with the default weights", () => {
    const factors = { skill_fit: 1, company_tier: 0.6, location: 0.5, recency: 1, reachability: 0.2, experience: 0.8, comp: 0.5 };
    const w = DEFAULT_WEIGHTS;
    const expected =
      ((w.skill_fit * 1 + w.company_tier * 0.6 + w.location * 0.5 + w.recency * 1 + w.reachability * 0.2 + w.experience * 0.8 + w.comp * 0.5) /
        Object.values(w).reduce((a, b) => a + b, 0)) *
      100;
    const r = computeScore({ factors });
    expect(r.score).toBeCloseTo(expected, 2);
    expect(r.factors.company_tier).toEqual({ value: 0.6, weight: 3, points: 1.8, from: "ai" });
    expect(r.missing).toEqual([]);
  });

  it("uses the search's own weights; a weight of 0 ignores that factor", () => {
    const weights = { ...DEFAULT_WEIGHTS, skill_fit: 0, company_tier: 0, location: 0, recency: 0, reachability: 0, experience: 0, comp: 1 };
    expect(computeScore({ factors: { ...all(1), comp: 0.25 }, weights }).score).toBe(25);
  });

  it("all weights 0 → score 0 rather than dividing by zero", () => {
    const weights = Object.fromEntries(SCORE_FACTORS.map((f) => [f, 0])) as typeof DEFAULT_WEIGHTS;
    expect(computeScore({ factors: all(1), weights }).score).toBe(0);
  });

  it("missing factors count as 0.5 and are listed", () => {
    const r = computeScore({ factors: { skill_fit: 1 } });
    expect(r.missing).toEqual(SCORE_FACTORS.filter((f) => f !== "skill_fit"));
    expect(r.factors.comp).toMatchObject({ value: 0.5, from: "default" });
    expect(computeScore({ factors: {} }).score).toBe(50);
    expect(computeScore({ factors: null }).score).toBe(50);
  });

  it("clamps values outside 0–1", () => {
    expect(computeScore({ factors: all(7) }).score).toBe(100);
    expect(computeScore({ factors: all(-1) }).score).toBe(0);
  });

  it("recency comes from the posted date when there is one, overriding the AI's value", () => {
    const r = computeScore({ factors: { ...all(1), recency: 1 }, postedAt: "2026-12-06T12:00:00Z", now });
    expect(r.factors.recency).toMatchObject({ value: 0.5, from: "app" });
    expect(r.missing).toEqual([]);
  });

  it("uses the search's band cut-offs", () => {
    const factors = all(0.6); // 60
    expect(computeScore({ factors }).band).toBe(2);
    expect(computeScore({ factors, bands: { band1: 55, band2: 40 } }).band).toBe(1);
    expect(computeScore({ factors, bands: { band1: 90, band2: 61 } }).band).toBe(3);
  });
});

describe("recencyFromPostedAt", () => {
  it("1 today, 0.5 at 15 days, 0 at 30+ days, 1 for the future", () => {
    expect(recencyFromPostedAt("2026-12-21T12:00:00Z", now)).toBe(1);
    expect(recencyFromPostedAt("2026-12-06T12:00:00Z", now)).toBe(0.5);
    expect(recencyFromPostedAt("2026-11-21T12:00:00Z", now)).toBe(0);
    expect(recencyFromPostedAt("2026-10-01", now)).toBe(0);
    expect(recencyFromPostedAt("2026-12-25", now)).toBe(1);
  });
  it("a bad date counts as 0.5", () => {
    expect(recencyFromPostedAt("nope", now)).toBe(0.5);
  });
});

describe("bandFor", () => {
  it("cut-offs are inclusive", () => {
    expect(bandFor(70)).toBe(1);
    expect(bandFor(69.99)).toBe(2);
    expect(bandFor(50)).toBe(2);
    expect(bandFor(49.99)).toBe(3);
  });
});
