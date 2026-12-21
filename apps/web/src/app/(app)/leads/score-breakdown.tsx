"use client";
import { SCORE_FACTORS, SCORE_FACTOR_LABELS, type ScoreFactor } from "@jhc/shared";

/** What the app stored when it worked out the score (see packages/core/src/scoring.ts). */
export type StoredBreakdown = {
  factors?: Partial<Record<ScoreFactor, { value: number; weight: number; points: number; from: "ai" | "app" | "default" }>>;
  totalWeight?: number;
  score?: number;
  band?: number;
  bands?: { band1: number; band2: number };
  missing?: ScoreFactor[];
};

const FROM_LABEL = { ai: "from your AI", app: "worked out by the app from the posted date", default: "not given, counted as 0.5" } as const;

export function hasBreakdown(b: StoredBreakdown | null | undefined): b is StoredBreakdown & { factors: NonNullable<StoredBreakdown["factors"]> } {
  return !!b?.factors && Object.keys(b.factors).length > 0;
}

/** One line per factor, for a hover title on the score cell. */
export function breakdownTitle(b: StoredBreakdown | null | undefined): string | undefined {
  if (!hasBreakdown(b)) return undefined;
  const lines = SCORE_FACTORS.filter((f) => b.factors[f]).map((f) => {
    const x = b.factors[f]!;
    return `${SCORE_FACTOR_LABELS[f]}: ${x.value.toFixed(2)} × weight ${x.weight}${x.from === "default" ? " (not given)" : x.from === "app" ? " (from posted date)" : ""}`;
  });
  return [`Score ${b.score ?? "?"} = points ÷ total weight ${b.totalWeight ?? "?"} × 100`, ...lines].join("\n");
}

/** The score breakdown in the lead panel: a bar per factor (value 0–1) with its weight. */
export function ScoreBreakdown({ breakdown }: { breakdown: StoredBreakdown }) {
  if (!hasBreakdown(breakdown)) return null;
  const f = breakdown.factors;
  return (
    <details className="mt-1 text-sm" data-testid="score-breakdown">
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">How this score was worked out</summary>
      <table className="mt-2 w-full text-xs">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-0.5 font-medium">Factor</th>
            <th className="py-0.5 font-medium">Value (0–1)</th>
            <th className="py-0.5 text-right font-medium">Weight</th>
          </tr>
        </thead>
        <tbody>
          {SCORE_FACTORS.filter((k) => f[k]).map((k) => {
            const x = f[k]!;
            return (
              <tr key={k} title={FROM_LABEL[x.from]} data-testid="score-factor">
                <td className="py-0.5 pr-2">
                  {SCORE_FACTOR_LABELS[k]}
                  {x.from !== "ai" && <span className="text-muted-foreground">{x.from === "app" ? " ·date" : " ·n/a"}</span>}
                </td>
                <td className="py-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-16 overflow-hidden rounded bg-muted">
                      <span className={`block h-full ${x.from === "default" ? "bg-muted-foreground/40" : "bg-highlight"}`} style={{ width: `${Math.round(x.value * 100)}%` }} />
                    </span>
                    <span className="tabular-nums">{x.value.toFixed(2)}</span>
                  </span>
                </td>
                <td className="py-0.5 text-right tabular-nums">{x.weight}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        Score = Σ weight × value ÷ total weight ({breakdown.totalWeight}) × 100.
        {breakdown.bands && ` Band 1 from ${breakdown.bands.band1}, band 2 from ${breakdown.bands.band2}.`}
        {breakdown.missing?.length ? " “n/a” = your AI didn't give it, so it counts as 0.5." : ""} Change the weights in Settings → Searches.
      </p>
    </details>
  );
}
