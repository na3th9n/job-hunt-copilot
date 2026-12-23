/**
 * What "Export my data" includes: every user-owned table (USER_OWNED_TABLES in
 * packages/db/src/schema.ts) with the column to page through it by, plus the
 * import keys' safe columns. A DB test in packages/db checks this list stays
 * complete when tables are added.
 */
export const EXPORT_TABLES: ReadonlyArray<{ table: string; order: string }> = [
  { table: "profiles", order: "user_id" },
  { table: "tracks", order: "id" },
  { table: "search_configs", order: "id" },
  { table: "search_config_versions", order: "id" },
  { table: "user_company_prefs", order: "company_id" },
  { table: "company_aliases", order: "id" },
  { table: "runs", order: "id" },
  { table: "leads", order: "id" },
  { table: "filtered_out", order: "id" },
  { table: "postings", order: "id" },
  { table: "applications", order: "id" },
  { table: "application_events", order: "id" },
  { table: "inbox_items", order: "id" },
  { table: "contacts", order: "id" },
  { table: "outreach", order: "id" },
  { table: "queue_items", order: "id" },
  { table: "notifications", order: "id" },
  { table: "source_cursors", order: "source" },
  { table: "game_profile", order: "user_id" },
  { table: "game_runs", order: "id" },
  { table: "game_rewards", order: "id" },
];

/** Import keys: never the hash. */
export const IMPORT_KEY_COLUMNS = "id, name, prefix, created_at, last_used_at, revoked_at";
