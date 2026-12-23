/**
 * "Export my data" (M9, spec §6.6): every row the signed-in user owns, as one
 * JSON file. Runs as the user (RLS), so it can only ever return their own rows.
 * Behind the sign-in proxy; getCurrentUser() also checks the allow-list.
 */
import { getCurrentUser } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { EXPORT_TABLES, IMPORT_KEY_COLUMNS } from "./tables";

export async function GET() {
  const user = await getCurrentUser();
  const db = await createClient();
  const tables: Record<string, unknown[]> = {};
  try {
    await Promise.all(
      EXPORT_TABLES.map(async ({ table, order }) => {
        tables[table] = await fetchAll<unknown>((from, to) => db.from(table).select("*").order(order).range(from, to));
      }),
    );
    tables.import_keys = await fetchAll<unknown>((from, to) => db.from("import_keys").select(IMPORT_KEY_COLUMNS).order("id").range(from, to));
  } catch {
    return Response.json({ error: "Couldn't export your data. Try again." }, { status: 500 });
  }
  const now = new Date();
  const body = {
    about: "Everything Job Hunt Copilot stores for you. Import keys are listed without their secret (only a hash is stored).",
    exportedAt: now.toISOString(),
    user: { id: user.id, email: user.email },
    counts: Object.fromEntries(Object.entries(tables).map(([t, rows]) => [t, rows.length])),
    tables,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="job-hunt-copilot-export-${now.toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
