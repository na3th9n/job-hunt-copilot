/**
 * Saves parsed Sheet rows. Always called with a Supabase client acting as the
 * signed-in user, so Row Level Security applies to every read and write.
 *
 * Re-importing is safe: each row has a per-user dedupe key, and rows whose key
 * already exists are left untouched (never overwritten), so edits made in the
 * app survive a second import.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalize,
  type AnyParseResult,
  type ApplicationRow,
  type ImportKind,
  type LeadRow,
  type OutreachRow,
  type RowError,
} from "./parse";

export type ImportPreview = {
  kind: ImportKind;
  total: number;
  new: number;
  alreadyImported: number;
  duplicatesInFile: number;
  blank: number;
  errors: RowError[];
};

export type ImportOutcome = ImportPreview & { inserted: number };

const TABLE: Record<ImportKind, string> = {
  applications: "applications",
  leads: "leads",
  outreach: "outreach",
};

const CHUNK = 200;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function existingKeys(db: SupabaseClient, table: string, userId: string, keys: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const part of chunks([...new Set(keys)])) {
    const { data, error } = await db.from(table).select("dedupe_key").eq("user_id", userId).in("dedupe_key", part);
    if (error) throw new Error(`Couldn't read existing ${table}: ${error.message}`);
    for (const r of data ?? []) found.add(r.dedupe_key as string);
  }
  return found;
}

export async function previewImport(db: SupabaseClient, userId: string, parsed: AnyParseResult): Promise<ImportPreview> {
  const keys = parsed.rows.map((r) => r.dedupe_key);
  const existing = await existingKeys(db, TABLE[parsed.kind], userId, keys);
  const alreadyImported = keys.filter((k) => existing.has(k)).length;
  return {
    kind: parsed.kind,
    total: parsed.rows.length + parsed.errors.length + parsed.duplicatesInFile,
    new: keys.length - alreadyImported,
    alreadyImported,
    duplicatesInFile: parsed.duplicatesInFile,
    blank: parsed.blank,
    errors: parsed.errors,
  };
}

async function insertIgnoringExisting(db: SupabaseClient, table: string, rows: Record<string, unknown>[]) {
  let inserted = 0;
  for (const part of chunks(rows)) {
    const { data, error } = await db
      .from(table)
      .upsert(part, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error(`Couldn't save ${table}: ${error.message}`);
    inserted += data?.length ?? 0;
  }
  return inserted;
}

export async function commitImport(db: SupabaseClient, userId: string, parsed: AnyParseResult): Promise<ImportOutcome> {
  const preview = await previewImport(db, userId, parsed);
  let inserted: number;
  if (parsed.kind === "applications") {
    inserted = await insertIgnoringExisting(
      db,
      "applications",
      (parsed.rows as ApplicationRow[]).map((r) => ({
        user_id: userId,
        company_name: r.company_name,
        position: r.position,
        date_applied: r.date_applied,
        status: r.status,
        notes: r.notes,
        last_activity_at: r.date_applied ? `${r.date_applied}T12:00:00Z` : null,
        dedupe_key: r.dedupe_key,
      })),
    );
  } else if (parsed.kind === "leads") {
    inserted = await insertIgnoringExisting(
      db,
      "leads",
      (parsed.rows as LeadRow[]).map((r) => ({
        user_id: userId,
        company_name: r.company_name,
        role_title: r.role_title,
        location: r.location,
        track: r.track,
        posted_at: r.posted_at,
        priority_band: r.priority_band,
        status: r.status,
        apply_url: r.apply_url,
        source_url: r.source_url,
        notes: r.notes,
        notes_raw: r.notes_raw,
        source: "import",
        dedupe_key: r.dedupe_key,
      })),
    );
  } else {
    inserted = await commitOutreach(db, userId, parsed.rows as OutreachRow[]);
  }
  return { ...preview, inserted };
}

/** Contacts first (one per company + name), then outreach rows linked to them. */
async function commitOutreach(db: SupabaseClient, userId: string, rows: OutreachRow[]) {
  const contacts = new Map<string, OutreachRow["contact"] & { company_name: string }>();
  for (const r of rows) if (!contacts.has(r.contact.dedupe_key)) contacts.set(r.contact.dedupe_key, { ...r.contact, company_name: r.company_name });
  await insertIgnoringExisting(
    db,
    "contacts",
    [...contacts.values()].map((c) => ({ user_id: userId, source: "sheet import", ...c })),
  );
  const contactIds = new Map<string, string>();
  for (const part of chunks([...contacts.keys()])) {
    const { data, error } = await db.from("contacts").select("id, dedupe_key").eq("user_id", userId).in("dedupe_key", part);
    if (error) throw new Error(`Couldn't read contacts: ${error.message}`);
    for (const c of data ?? []) contactIds.set(c.dedupe_key as string, c.id as string);
  }

  // Link to an application or lead with the same company + role, when there is exactly one.
  const links = await linkTargets(db, userId);
  return insertIgnoringExisting(
    db,
    "outreach",
    rows.map((r) => {
      const k = `${normalize(r.company_name)}|${normalize(r.role_title)}`;
      return {
        user_id: userId,
        contact_id: contactIds.get(r.contact.dedupe_key),
        application_id: r.role_title ? (links.applications.get(k) ?? null) : null,
        lead_id: r.role_title ? (links.leads.get(k) ?? null) : null,
        role_title: r.role_title,
        channel: r.channel,
        status: r.status,
        date_sent: r.date_sent,
        follow_up_due: r.follow_up_due,
        connection_note: r.connection_note,
        follow_up_message: r.follow_up_message,
        notes: r.notes,
        dedupe_key: r.dedupe_key,
      };
    }),
  );
}

async function linkTargets(db: SupabaseClient, userId: string) {
  const unique = (pairs: Array<[string, string]>) => {
    const counts = new Map<string, number>();
    for (const [k] of pairs) counts.set(k, (counts.get(k) ?? 0) + 1);
    return new Map(pairs.filter(([k]) => counts.get(k) === 1));
  };
  const all = async (table: string, roleCol: string) => {
    const out: Array<[string, string]> = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from(table)
        .select(`id, company_name, ${roleCol}`)
        .eq("user_id", userId)
        .range(from, from + 999);
      if (error) throw new Error(`Couldn't read ${table}: ${error.message}`);
      for (const r of (data ?? []) as unknown as Record<string, string>[])
        out.push([`${normalize(r.company_name)}|${normalize(r[roleCol])}`, r.id!]);
      if (!data || data.length < 1000) break;
    }
    return unique(out);
  };
  return { applications: await all("applications", "position"), leads: await all("leads", "role_title") };
}
