import "server-only";
import postgres from "postgres";

/**
 * Direct database connection for the connector (D16). Every query runs
 * inside runAsUser(), as the import key's owner, so Row Level Security still
 * limits it to that user's rows. On Vercel this is Supabase's transaction
 * pooler, so prepared statements are off.
 */
let client: postgres.Sql | null = null;

export function db(): postgres.Sql {
  if (client) return client;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing environment variable DATABASE_URL");
  client = postgres(url, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10, onnotice: () => {} });
  return client;
}
