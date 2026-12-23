/**
 * M9 "Export my data" must include every user-owned table. If you add a table
 * to USER_OWNED_TABLES, add it to apps/web/src/app/api/export/tables.ts too.
 */
import { describe, expect, it } from "vitest";
import { EXPORT_TABLES, IMPORT_KEY_COLUMNS } from "../../../../apps/web/src/app/api/export/tables";
import { USER_OWNED_TABLES } from "../../src/schema";

describe("export my data", () => {
  it("covers exactly the user-owned tables", () => {
    expect(EXPORT_TABLES.map((t) => t.table).sort()).toEqual([...USER_OWNED_TABLES].sort());
  });

  it("never exports an import key's hash", () => {
    expect(IMPORT_KEY_COLUMNS).not.toMatch(/hash/);
  });
});
