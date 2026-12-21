import type postgres from "postgres";
import { applyAutoReject } from "./auto-reject";
import { buildDigests } from "./digest";
import { fetchSources } from "./fetch";
import type { MaintenanceStep } from "./types";
import { applyLeadUpkeep } from "./upkeep";

export type { MaintenanceStep } from "./types";
export { applyAutoReject, applyLeadUpkeep, buildDigests, fetchSources };

/** The app's own daily job (Vercel cron): fetch sources, tidy leads, auto-reject, then notify. */
export async function runDailyMaintenance(sql: postgres.Sql, opts: { now?: Date; log?: (msg: string) => void; userId?: string } = {}) {
  const now = opts.now ?? new Date();
  const log = opts.log ?? (() => {});
  const steps: Array<[string, MaintenanceStep]> = [
    ["fetch", fetchSources],
    ["upkeep", applyLeadUpkeep],
    ["autoReject", applyAutoReject],
    ["digest", buildDigests],
  ];
  const result: Record<string, Record<string, number> | { error: string }> = {};
  for (const [name, step] of steps) {
    try {
      result[name] = await step(sql, { now, log, userId: opts.userId });
    } catch (e) {
      log(`${name} failed: ${(e as Error).message}`);
      result[name] = { error: (e as Error).message };
    }
  }
  return result;
}
