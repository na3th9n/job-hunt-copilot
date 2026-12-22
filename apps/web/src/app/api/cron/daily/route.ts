/**
 * The app's own daily job (Milestone 7, D5, D19): Vercel cron calls this once
 * a day (see vercel.json). Fetches sources, tidies leads, auto-rejects and
 * builds notifications. It sends no email: the summary email goes out right
 * after each user's AI finishes its daily run (finish_run). No AI calls (D16).
 * Vercel sends `Authorization: Bearer ${CRON_SECRET}`; anything else is refused.
 */
import { timingSafeEqual } from "node:crypto";
import { runDailyMaintenance } from "@jhc/core/maintenance";
import { db } from "@/lib/db";

export const maxDuration = 300;

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const log: string[] = [];
  const started = Date.now();
  const result = await runDailyMaintenance(db(), { log: (m) => log.push(m) });
  for (const line of log) console.log(`[cron/daily] ${line}`);
  return Response.json({ ok: true, ms: Date.now() - started, result, log });
}
