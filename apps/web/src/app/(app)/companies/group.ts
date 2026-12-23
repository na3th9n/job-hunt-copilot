import { normalize } from "@jhc/core";

/**
 * Groups a user's leads, applications, contacts, outreach and company
 * preferences by company (M9). "Acme", "ACME Inc." and "acme, inc" are the
 * same company: names are normalized (lower-case, accents and punctuation
 * removed) and a trailing legal suffix is dropped.
 */

const SUFFIX = / (inc|llc|ltd|limited|corp|corporation|co|gmbh|plc|pbc)$/;

/** The key a company is grouped (and linked) by. Empty for blank names. */
export function companyKey(name: string | null | undefined): string {
  let k = normalize(name);
  // Drop at most one legal suffix, but never the whole name ("Co" stays "co").
  if (SUFFIX.test(k) && k.replace(SUFFIX, "").trim()) k = k.replace(SUFFIX, "").trim();
  return k;
}

/** Statuses where a lead still needs a decision. */
export const OPEN_LEAD_STATUSES = new Set(["not_applied", "pending"]);

export type GroupInput = {
  leads: Array<{ company_name: string; status: string; priority_band: number | null; created_at?: string | null }>;
  applications: Array<{ company_name: string; status: string; date_applied: string | null; last_activity_at?: string | null; created_at?: string | null }>;
  contacts: Array<{ id: string; company_name: string | null }>;
  outreach: Array<{ contact_id: string; status: string }>;
  prefs: Array<{
    tier_override: number | null;
    location_exempt: boolean;
    notes: string | null;
    companies: { name: string; tier: number | null } | null;
  }>;
};

export type CompanySummary = {
  key: string;
  name: string;
  leads: number;
  openLeads: number;
  /** Best (lowest) priority band among open leads. */
  bestBand: number | null;
  applications: number;
  /** Status of the most recent application. */
  latestAppStatus: string | null;
  contacts: number;
  outreach: number;
  /** On the watch-list = the user has a preferences row for it. */
  watched: boolean;
  tier: number | null;
  tierOverride: number | null;
  locationExempt: boolean;
  hasNotes: boolean;
  /** Latest date seen in any of its rows (ISO), for sorting. */
  lastActivity: string | null;
};

type Acc = CompanySummary & { spellings: Map<string, number>; latestAppAt: string };

const later = (a: string | null, b: string | null | undefined) => (b && (!a || b > a) ? b : a);

export function groupCompanies(input: GroupInput): CompanySummary[] {
  const groups = new Map<string, Acc>();
  const get = (rawName: string | null | undefined): Acc | null => {
    const key = companyKey(rawName);
    if (!key) return null;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        name: "",
        leads: 0,
        openLeads: 0,
        bestBand: null,
        applications: 0,
        latestAppStatus: null,
        contacts: 0,
        outreach: 0,
        watched: false,
        tier: null,
        tierOverride: null,
        locationExempt: false,
        hasNotes: false,
        lastActivity: null,
        spellings: new Map(),
        latestAppAt: "",
      };
      groups.set(key, g);
    }
    const spelled = (rawName ?? "").trim();
    g.spellings.set(spelled, (g.spellings.get(spelled) ?? 0) + 1);
    return g;
  };

  for (const l of input.leads) {
    const g = get(l.company_name);
    if (!g) continue;
    g.leads++;
    if (OPEN_LEAD_STATUSES.has(l.status)) {
      g.openLeads++;
      if (l.priority_band != null && (g.bestBand == null || l.priority_band < g.bestBand)) g.bestBand = l.priority_band;
    }
    g.lastActivity = later(g.lastActivity, l.created_at);
  }

  for (const a of input.applications) {
    const g = get(a.company_name);
    if (!g) continue;
    g.applications++;
    const at = a.last_activity_at ?? a.date_applied ?? a.created_at ?? "";
    if (g.latestAppStatus == null || at > g.latestAppAt) {
      g.latestAppStatus = a.status;
      g.latestAppAt = at;
    }
    g.lastActivity = later(g.lastActivity, at || null);
  }

  const contactGroup = new Map<string, Acc>();
  for (const c of input.contacts) {
    const g = get(c.company_name);
    if (!g) continue;
    g.contacts++;
    contactGroup.set(c.id, g);
  }
  for (const o of input.outreach) {
    const g = contactGroup.get(o.contact_id);
    if (g) g.outreach++;
  }

  for (const p of input.prefs) {
    const g = get(p.companies?.name);
    if (!g) continue;
    g.watched = true;
    g.tier = p.companies?.tier ?? g.tier;
    g.tierOverride = p.tier_override ?? g.tierOverride;
    g.locationExempt ||= p.location_exempt;
    g.hasNotes ||= Boolean(p.notes?.trim());
  }

  return [...groups.values()]
    .map((g): CompanySummary => {
      const { spellings, latestAppAt, ...rest } = g;
      void latestAppAt;
      return { ...rest, name: displayName(spellings) };
    })
    .sort(
      (a, b) =>
        Number(b.watched) - Number(a.watched) ||
        b.leads + b.applications + b.contacts - (a.leads + a.applications + a.contacts) ||
        a.name.localeCompare(b.name),
    );
}

/** The most-used spelling; ties go to the one seen first. */
function displayName(spellings: Map<string, number>): string {
  let best = "";
  let n = 0;
  for (const [s, c] of spellings) if (s && c > n) [best, n] = [s, c];
  return best;
}

/** Shown tier: the user's own override wins over the shared one. */
export const effectiveTier = (c: { tier: number | null; tierOverride: number | null }) => c.tierOverride ?? c.tier;
