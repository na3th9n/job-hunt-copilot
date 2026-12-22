/**
 * Lead upkeep (spec §3.2 step 1), no AI:
 * - "Not applied" leads posted (or, with no posted date, added) more than the
 *   search's expiryDays ago (30 if the lead has no search) become "expired".
 * - Leads whose company + role match an application become "applied", and the
 *   application gets linked to the lead if it has no lead yet.
 * "Skipped" and "on hold" (pending) leads are never touched. Runs as the
 * database owner, so every query filters by user_id itself.
 */
import { SearchSettings } from "@jhc/shared";
import { normalize } from "../import/parse";
import type { MaintenanceStep } from "./types";

const DEFAULT_EXPIRY_DAYS = SearchSettings.parse({}).expiryDays;

/** Company names compared without "Inc", "LLC" and the like. */
export function companyKey(name: string): string {
  return normalize(name)
    .replace(/\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|plc|gmbh)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const applyLeadUpkeep: MaintenanceStep = async (sql, { now, log, userId }) => {
  const forUser = userId ? sql`and l.user_id = ${userId}` : sql``;

  // 1. Applied matching first, so a lead you applied to never expires.
  const leads = await sql`
    select l.id, l.user_id, l.company_name, l.role_title, l.status
    from public.leads l
    where l.status in ('not_applied', 'expired', 'closed', 'applied') ${forUser}`;
  const apps = await sql`
    select a.id, a.user_id, a.company_name, a.position, a.lead_id, a.created_at
    from public.applications a
    where true ${userId ? sql`and a.user_id = ${userId}` : sql``}
    order by a.created_at`;
  const appsByKey = new Map<string, Array<{ id: string; leadId: string | null }>>();
  for (const a of apps) {
    const key = `${a.user_id}|${companyKey(a.company_name as string)}|${normalize(a.position as string)}`;
    const list = appsByKey.get(key) ?? [];
    list.push({ id: a.id as string, leadId: (a.lead_id as string | null) ?? null });
    appsByKey.set(key, list);
  }
  const linkedLeads = new Set(apps.map((a) => a.lead_id as string | null).filter(Boolean));
  const toApplied: Array<{ id: string; userId: string }> = [];
  const links: Array<{ appId: string; leadId: string; userId: string }> = [];
  for (const l of leads) {
    const key = `${l.user_id}|${companyKey(l.company_name as string)}|${normalize(l.role_title as string)}`;
    const matches = appsByKey.get(key);
    if (!matches) continue;
    if (l.status !== "applied") toApplied.push({ id: l.id as string, userId: l.user_id as string });
    if (!linkedLeads.has(l.id)) {
      const free = matches.find((m) => m.leadId === null);
      if (free) {
        free.leadId = l.id as string;
        linkedLeads.add(l.id);
        links.push({ appId: free.id, leadId: l.id as string, userId: l.user_id as string });
      }
    }
  }
  for (const t of toApplied) {
    await sql`update public.leads set status = 'applied', status_changed_at = ${now} where id = ${t.id} and user_id = ${t.userId} and status in ('not_applied', 'expired', 'closed')`;
  }
  for (const k of links) {
    await sql`update public.applications set lead_id = ${k.leadId} where id = ${k.appId} and user_id = ${k.userId} and lead_id is null`;
  }

  // 2. Expiry: strictly more than expiryDays old.
  const expired = await sql`
    update public.leads l set status = 'expired', status_changed_at = ${now}
    where l.status = 'not_applied' ${forUser}
      and coalesce(l.posted_at, l.created_at) < ${now}::timestamptz - make_interval(days => coalesce(
        (select case when sc.settings->>'expiryDays' ~ '^[0-9]{1,3}$' then (sc.settings->>'expiryDays')::int end
         from public.search_configs sc where sc.id = l.search_config_id and sc.user_id = l.user_id),
        ${DEFAULT_EXPIRY_DAYS}::int))
    returning l.id`;

  const counts = { expired: expired.length, markedApplied: toApplied.length, applicationsLinked: links.length };
  log(`upkeep: ${counts.expired} expired, ${counts.markedApplied} marked applied, ${counts.applicationsLinked} applications linked`);
  return counts;
};
