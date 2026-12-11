"use server";
import { commitImport, detectKind, parseImport, previewImport, type ImportKind, type ImportOutcome, type ImportPreview } from "@jhc/core";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const KINDS: ImportKind[] = ["applications", "leads", "outreach"];
const MAX_BYTES = 4_000_000;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

function pickKind(text: string, kind: ImportKind | null): ImportKind | null {
  if (kind && KINDS.includes(kind)) return kind;
  return detectKind(text);
}

/** Reads a CSV and reports what an import would do. Saves nothing. */
export async function previewCsv(text: string, kind: ImportKind | null): Promise<Result<ImportPreview>> {
  const user = await getCurrentUser();
  if (text.length > MAX_BYTES) return { ok: false, error: "That file is too big (4 MB max)." };
  const k = pickKind(text, kind);
  if (!k) return { ok: false, error: "Couldn't tell which Sheet tab this is. Pick it from the list." };
  try {
    return { ok: true, value: await previewImport(await createClient(), user.id, parseImport(text, k)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Imports a CSV for the signed-in user. Rows already imported are skipped, never overwritten. */
export async function importCsv(text: string, kind: ImportKind): Promise<Result<ImportOutcome>> {
  const user = await getCurrentUser();
  if (text.length > MAX_BYTES) return { ok: false, error: "That file is too big (4 MB max)." };
  if (!KINDS.includes(kind)) return { ok: false, error: "Unknown tab." };
  try {
    const outcome = await commitImport(await createClient(), user.id, parseImport(text, kind));
    revalidatePath("/leads");
    revalidatePath("/applications");
    return { ok: true, value: outcome };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
