import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * from "./schema";
export { schema };

/** Server-side DB client. Connects as the database owner, so it bypasses RLS: server code only. */
export function createDb(url: string) {
  const client = postgres(url, { prepare: false });
  return { db: drizzle(client, { schema }), client };
}
