import type postgres from "postgres";

/**
 * Runs `fn` in a transaction as the given user: role `authenticated` with
 * their id in the JWT claims, exactly like a signed-in browser request. Row
 * Level Security therefore limits every query to that user's rows, so an
 * import key can never read or write anyone else's data.
 */
export async function runAsUser<T>(sql: postgres.Sql, userId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return (await sql.begin(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx.unsafe("set local role authenticated");
    return fn(tx);
  })) as T;
}

/** Checks an import key. Returns its owner's id, or null if it's wrong, revoked or the owner lost access. */
export async function verifyImportKey(sql: postgres.Sql, key: string | null | undefined): Promise<string | null> {
  if (!key || !/^jhc_[0-9a-f]{48}$/.test(key)) return null;
  const [row] = await sql`select public.verify_import_key(${key}) as user_id`;
  return (row?.user_id as string | null) ?? null;
}

/** Reads the key from "Authorization: Bearer jhc_..." (or "x-import-key"). */
export function keyFromHeaders(headers: Headers): string | null {
  const auth = headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return headers.get("x-import-key")?.trim() ?? null;
}
