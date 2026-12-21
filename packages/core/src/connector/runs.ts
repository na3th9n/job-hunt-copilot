import type postgres from "postgres";

/** Adds to a run's counters (e.g. { leadsAdded: 3 }) and marks it active. No-op without a run id. */
export async function bumpRunCounts(tx: postgres.TransactionSql, runId: string | null | undefined, add: Record<string, number>) {
  if (!runId) return;
  const [row] = await tx`select counts from public.runs where id = ${runId}`;
  if (!row) return;
  const counts = { ...(row.counts as Record<string, number>) };
  for (const [k, v] of Object.entries(add)) counts[k] = (counts[k] ?? 0) + v;
  await tx`update public.runs set counts = ${tx.json(counts)}, last_activity_at = now() where id = ${runId}`;
}
