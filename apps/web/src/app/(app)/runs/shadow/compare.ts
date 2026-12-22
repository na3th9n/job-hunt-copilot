/**
 * Shadow mode (spec §12.4): compares what the old scheduled task found (the
 * Google Sheet) with what the app's prompts found, matched by normalized
 * company + role. Pure functions, unit-tested in compare.test.ts.
 */
import { dedupeKey } from "@jhc/core";

export type ShadowLead = { company: string; role: string; location: string | null; link: string | null; at: string | null };
export type ShadowApp = { company: string; position: string; status: string };
export type LeadComparison = { both: ShadowLead[]; onlyOld: ShadowLead[]; onlyNew: ShadowLead[] };
export type AppDiff = { company: string; position: string; sheetStatus: string; appStatus: string };
export type AppComparison = { matched: number; differ: AppDiff[]; onlySheet: number; onlyApp: number };

/** Company + role, normalized (location left out: the two often write it differently). */
export const shadowKey = (company: string, role: string) => dedupeKey(company, role);

function byKey<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, T>();
  for (const r of rows) if (!m.has(key(r))) m.set(key(r), r);
  return m;
}

/**
 * `alsoBoth`: keys known to be found by both even though only one row exists
 * (an imported lead the app's AI found again and filled in).
 */
export function compareLeads(oldLeads: ShadowLead[], newLeads: ShadowLead[], alsoBoth: Set<string> = new Set()): LeadComparison {
  const k = (l: ShadowLead) => shadowKey(l.company, l.role);
  const oldMap = byKey(oldLeads, k);
  const newMap = byKey(newLeads, k);
  const both: ShadowLead[] = [];
  const onlyOld: ShadowLead[] = [];
  for (const [key, l] of oldMap) (newMap.has(key) || alsoBoth.has(key) ? both : onlyOld).push(newMap.get(key) ?? l);
  const onlyNew = [...newMap].filter(([key]) => !oldMap.has(key)).map(([, l]) => l);
  const sort = (xs: ShadowLead[]) => xs.sort((a, b) => a.company.localeCompare(b.company) || a.role.localeCompare(b.role));
  return { both: sort(both), onlyOld: sort(onlyOld), onlyNew: sort(onlyNew) };
}

/** Applications in both whose status differs (the Sheet vs the app). */
export function compareApplications(sheet: ShadowApp[], app: ShadowApp[]): AppComparison {
  const k = (a: ShadowApp) => shadowKey(a.company, a.position);
  const appMap = byKey(app, k);
  const sheetMap = byKey(sheet, k);
  const differ: AppDiff[] = [];
  let matched = 0;
  for (const [key, s] of sheetMap) {
    const a = appMap.get(key);
    if (!a) continue;
    matched++;
    if (a.status !== s.status) differ.push({ company: s.company, position: s.position, sheetStatus: s.status, appStatus: a.status });
  }
  const onlySheet = sheetMap.size - matched;
  const onlyApp = [...appMap.keys()].filter((key) => !sheetMap.has(key)).length;
  return { matched, differ: differ.sort((a, b) => a.company.localeCompare(b.company)), onlySheet, onlyApp };
}

/** True when an ISO date/time falls within [from, to] (YYYY-MM-DD, inclusive). */
export function inRange(iso: string | null, from: string, to: string): boolean {
  if (!iso) return false;
  const d = iso.slice(0, 10);
  return d >= from && d <= to;
}

/** A YYYY-MM-DD this many days before the given one. */
export function daysBefore(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
