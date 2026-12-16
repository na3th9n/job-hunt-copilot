import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../../src/schema";

const tables = (Object.values(schema) as unknown[]).filter((v): v is PgTable => is(v, PgTable));
const byName = new Map(tables.map((t) => [getTableConfig(t).name, t]));

describe("schema lists", () => {
  it("every table in the schema is classified exactly once", () => {
    const lists = [
      ...schema.USER_OWNED_TABLES,
      ...schema.KEY_TABLES,
      ...schema.SHARED_READ_TABLES,
      "allow_list",
    ];
    expect(new Set(lists).size).toBe(lists.length);
    expect([...byName.keys()].sort()).toEqual([...lists].sort());
  });

  it.each([...schema.USER_OWNED_TABLES, ...schema.KEY_TABLES])("%s has a non-null user_id", (name) => {
    const col = getTableConfig(byName.get(name)!).columns.find((c) => c.name === "user_id");
    expect(col?.notNull).toBe(true);
  });

  it("covers every table in spec §5 (minus the old plan's gmail_tokens / extension_sites, D16)", () => {
    const spec = [
      "profiles", "companies", "user_company_prefs", "leads", "applications", "application_events",
      "contacts", "outreach", "runs", "source_cursors", "search_configs",
      "search_config_versions", "filtered_out", "import_keys",
    ];
    expect(spec.filter((t) => !byName.has(t))).toEqual([]);
  });
});
