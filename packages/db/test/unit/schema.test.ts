import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../../src/schema";

const tables = Object.values(schema).filter(
  (v): v is PgTable => typeof v === "object" && v !== null && Symbol.for("drizzle:IsDrizzleTable") in v,
);
const byName = new Map(tables.map((t) => [getTableConfig(t).name, t]));

describe("schema lists", () => {
  it("every table in the schema is classified exactly once", () => {
    const lists = [
      ...schema.USER_OWNED_TABLES,
      ...schema.SERVER_ONLY_TABLES,
      ...schema.SHARED_READ_TABLES,
      "allow_list",
    ];
    expect(new Set(lists).size).toBe(lists.length);
    expect([...byName.keys()].sort()).toEqual([...lists].sort());
  });

  it.each([...schema.USER_OWNED_TABLES, ...schema.SERVER_ONLY_TABLES])("%s has a non-null user_id", (name) => {
    const col = getTableConfig(byName.get(name)!).columns.find((c) => c.name === "user_id");
    expect(col?.notNull).toBe(true);
  });

  it("covers every table in spec §5", () => {
    const spec = [
      "profiles", "companies", "user_company_prefs", "leads", "applications", "application_events",
      "contacts", "outreach", "runs", "source_cursors", "gmail_tokens", "search_configs",
      "search_config_versions", "filtered_out", "extension_sites",
    ];
    expect(spec.filter((t) => !byName.has(t))).toEqual([]);
  });
});
