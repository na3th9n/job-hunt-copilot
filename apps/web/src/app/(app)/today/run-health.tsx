import Link from "next/link";
import { LocalTime } from "@/components/local-time";

export type LastRun = { type: string; status: string; channel: string | null; summary: string | null; created_at: string; finished_at: string | null };

const LABEL: Record<string, string> = {
  job_search: "Job search (your AI)",
  tracking: "Application tracking (your AI)",
  daily: "Daily run (your AI)",
  fetch: "Job sources (the app)",
};
const DAY_MS = 26 * 3600_000;

/** Last run per kind; red when an AI run hasn't arrived in about a day. */
export function RunHealth({ runs, hasSearch, nowIso, runsHref = "/runs" }: { runs: Record<string, LastRun | null>; hasSearch: boolean; nowIso: string; runsHref?: string }) {
  const now = new Date(nowIso).getTime();
  const stale = (r: LastRun | null) => !r || now - new Date(r.created_at).getTime() > DAY_MS;
  const aiKinds = ["job_search", "tracking", "daily"];
  const aiRuns = aiKinds.map((k) => runs[k]).filter(Boolean) as LastRun[];
  const noAiRun = aiRuns.every((r) => stale(r));
  const warn = hasSearch && noAiRun;
  const rows = Object.keys(LABEL).filter((k) => k !== "daily" || runs.daily);

  return (
    <section
      data-testid="run-health"
      data-state={warn ? "warn" : "ok"}
      className={`rounded-md border p-3 ${warn ? "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40" : "border-border"}`}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Run health</h2>
        <Link href={runsHref} className="text-xs text-muted-foreground hover:underline">
          All runs →
        </Link>
      </div>
      {warn && (
        <p className="mt-1 text-sm text-red-800 dark:text-red-300">
          No run from your AI in the last day. Check that its scheduled task is on (Settings → Connect your AI).
        </p>
      )}
      <ul className="mt-2 space-y-1.5 text-sm">
        {rows.map((k) => {
          const r = runs[k] ?? null;
          const bad = k !== "fetch" && k !== "daily" && hasSearch && stale(r);
          return (
            <li key={k} data-testid={`health-${k}`} className="flex flex-wrap gap-x-2">
              <span className={bad ? "text-red-700 dark:text-red-400" : ""}>{bad ? "✕" : r ? "●" : "○"}</span>
              <span className="font-medium">{LABEL[k]}</span>
              <span className="text-muted-foreground">
                {r ? (
                  <>
                    <LocalTime iso={r.created_at} /> · {r.status}
                    {r.summary ? ` · ${r.summary.length > 120 ? r.summary.slice(0, 117) + "…" : r.summary}` : ""}
                  </>
                ) : (
                  "none yet"
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
