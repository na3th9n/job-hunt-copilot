import type postgres from "postgres";

/**
 * A daily step the app runs itself, with no AI (D16, D19). Runs as the
 * server across all users, so every query must filter by user_id itself.
 * Returns counts for the log, e.g. { postingsAdded: 12 }.
 */
export type MaintenanceStep = (sql: postgres.Sql, opts: { now: Date; log: (msg: string) => void; userId?: string }) => Promise<Record<string, number>>;
