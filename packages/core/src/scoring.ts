/**
 * The weighted lead score (spec §4.2, D4). The user's AI reports each factor
 * as a number from 0 to 1; the app does the maths, so the score is the same
 * whichever AI sent it, and the user can see exactly how it was worked out.
 *
 *   score = Σ weight·factor / Σ weight × 100   (0–100)
 *   band  = 1 if score ≥ bands.band1, 2 if ≥ bands.band2, else 3
 *
 * Recency is worked out by the app from the posting date when there is one
 * (1.0 today, falling in a straight line to 0 at 30 days). A factor the AI
 * didn't report counts as 0.5, and the breakdown says so.
 */
import { DEFAULT_WEIGHTS, SCORE_FACTORS, type ScoreFactor } from "@jhc/shared";

export type FactorValues = Partial<Record<ScoreFactor, number>>;
export type Weights = Record<ScoreFactor, number>;
export type Bands = { band1: number; band2: number };

export const DEFAULT_BANDS: Bands = { band1: 70, band2: 50 };
/** A factor nobody reported counts as this. */
export const MISSING_FACTOR_VALUE = 0.5;
/** Recency reaches 0 after this many days. */
export const RECENCY_DAYS = 30;

export type FactorBreakdown = {
  value: number;
  weight: number;
  /** weight × value, before dividing by the total weight. */
  points: number;
  /** ai = reported by the user's AI; app = worked out by the app; default = missing, counted as 0.5. */
  from: "ai" | "app" | "default";
};

export type ScoreBreakdown = {
  factors: Record<ScoreFactor, FactorBreakdown>;
  totalWeight: number;
  score: number;
  band: 1 | 2 | 3;
  bands: Bands;
  /** Factors that were missing and counted as 0.5. */
  missing: ScoreFactor[];
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;

/** 1.0 for a posting from today (or the future), 0 at 30+ days old, straight line in between. */
export function recencyFromPostedAt(postedAt: Date | string, now: Date = new Date()): number {
  const posted = typeof postedAt === "string" ? new Date(postedAt) : postedAt;
  if (Number.isNaN(posted.getTime())) return MISSING_FACTOR_VALUE;
  const ageDays = (now.getTime() - posted.getTime()) / 86_400_000;
  return round(clamp01(1 - ageDays / RECENCY_DAYS), 3);
}

export function bandFor(score: number, bands: Bands = DEFAULT_BANDS): 1 | 2 | 3 {
  if (score >= bands.band1) return 1;
  if (score >= bands.band2) return 2;
  return 3;
}

export function computeScore(opts: {
  factors: FactorValues | null | undefined;
  weights?: Partial<Weights> | null;
  bands?: Bands | null;
  postedAt?: Date | string | null;
  now?: Date;
}): ScoreBreakdown {
  const weights: Weights = { ...DEFAULT_WEIGHTS, ...(opts.weights ?? {}) };
  const bands = opts.bands ?? DEFAULT_BANDS;
  const reported = opts.factors ?? {};
  const factors = {} as Record<ScoreFactor, FactorBreakdown>;
  const missing: ScoreFactor[] = [];
  let totalWeight = 0;
  let points = 0;

  for (const f of SCORE_FACTORS) {
    let value: number;
    let from: FactorBreakdown["from"];
    if (f === "recency" && opts.postedAt) {
      value = recencyFromPostedAt(opts.postedAt, opts.now);
      from = "app";
    } else if (typeof reported[f] === "number" && Number.isFinite(reported[f])) {
      value = clamp01(reported[f]!);
      from = "ai";
    } else {
      value = MISSING_FACTOR_VALUE;
      from = "default";
      missing.push(f);
    }
    const weight = Math.max(0, weights[f] ?? 0);
    totalWeight += weight;
    points += weight * value;
    factors[f] = { value, weight, points: round(weight * value, 3), from };
  }

  const score = totalWeight > 0 ? round((points / totalWeight) * 100) : 0;
  return { factors, totalWeight, score, band: bandFor(score, bands), bands, missing };
}
