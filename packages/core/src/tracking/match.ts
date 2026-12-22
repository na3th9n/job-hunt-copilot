/**
 * Matching an email to an application (spec §3.1 step 3): by normalized
 * company (with the user's aliases, e.g. Twitch → Amazon) and a fuzzy
 * position match ("Software Engineer, New Grad" ≈ "SWE New Grad 2026").
 * Pure functions, so they're easy to test.
 */

/** Legal-entity words that don't change which company it is. */
const COMPANY_NOISE = new Set(["inc", "incorporated", "llc", "ltd", "limited", "corp", "corporation", "co", "company", "gmbh", "plc", "the", "pbc", "ag", "sa"]);

/** "The Acme Corp., Inc." → "acme". Lower-case, no accents, no punctuation, no legal suffixes. */
export function normalizeCompany(s: string | null | undefined): string {
  const words = (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/\.(com|io|ai|co|net|org|dev)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const kept = words.filter((w) => !COMPANY_NOISE.has(w));
  return (kept.length ? kept : words).join(" ");
}

/** Alias table: normalized alias → normalized company. */
export type AliasMap = Map<string, string>;

export function buildAliasMap(rows: Array<{ alias: string; company_name: string }>): AliasMap {
  const m: AliasMap = new Map();
  for (const r of rows) {
    const a = normalizeCompany(r.alias);
    const c = normalizeCompany(r.company_name);
    if (a && c) m.set(a, c);
  }
  return m;
}

/** The company's canonical key: the normalized name, followed through the user's aliases (one hop). */
export function companyKey(name: string | null | undefined, aliases: AliasMap): string {
  const n = normalizeCompany(name);
  return aliases.get(n) ?? n;
}

// ---------- Positions ----------

/** Phrases rewritten before splitting into words (order matters: longer first). */
const PHRASES: Array<[RegExp, string]> = [
  [/\bsoftware development engineer\b/g, "software engineer"],
  [/\bsoftware developer\b/g, "software engineer"],
  [/\bsoftware engineering\b/g, "software engineer"],
  [/\bmember of technical staff\b/g, "software engineer"],
  [/\bnew grad(uate)?s?\b/g, "newgrad"],
  [/\buniversity grad(uate)?s?\b/g, "newgrad"],
  [/\brecent grad(uate)?s?\b/g, "newgrad"],
  [/\bcollege grad(uate)?s?\b/g, "newgrad"],
  [/\bentry level\b/g, "newgrad"],
  [/\bearly career\b/g, "newgrad"],
  [/\bfull stack\b/g, "fullstack"],
  [/\bfront end\b/g, "frontend"],
  [/\bback end\b/g, "backend"],
  [/\bmachine learning\b/g, "ml"],
  [/\bsite reliability\b/g, "sre"],
];

/** Single words rewritten to one spelling. */
const WORDS: Record<string, string[]> = {
  swe: ["software", "engineer"],
  sde: ["software", "engineer"],
  mts: ["software", "engineer"],
  eng: ["engineer"],
  engr: ["engineer"],
  engineers: ["engineer"],
  dev: ["engineer"],
  developer: ["engineer"],
  intern: ["intern"],
  internship: ["intern"],
  ng: ["newgrad"],
  grad: ["newgrad"],
  sr: ["senior"],
  jr: ["junior"],
  "1": ["i"],
  "2": ["ii"],
  "3": ["iii"],
};

/** Words that say nothing about which role it is. */
const POSITION_NOISE = new Set(["the", "a", "an", "of", "and", "for", "in", "at", "to", "role", "position", "team", "us", "usa", "remote", "hybrid", "onsite", "full", "time", "fulltime", "job", "opening", "req"]);

/** "SWE New Grad 2026 (Remote)" → { software, engineer, newgrad }. Years and req ids are dropped. */
export function positionTokens(s: string | null | undefined): Set<string> {
  let t = (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b[a-z]{1,4}-?\d{3,}\b/g, " ") // requisition ids: R-12345, JR123456, REQ-1234
    .replace(/[^a-z0-9]+/g, " ");
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  const out = new Set<string>();
  for (const w of t.split(" ")) {
    if (!w || POSITION_NOISE.has(w)) continue;
    if (/^(19|20)\d\d$/.test(w)) continue; // a year: "2026"
    if (/^\d{4,}$/.test(w) || /^[a-z]*\d{4,}[a-z0-9]*$/.test(w)) continue; // a requisition id
    for (const x of WORDS[w] ?? [w]) out.add(x);
  }
  return out;
}

/**
 * How alike two positions are, 0–1. Dice overlap, but a title that is wholly
 * contained in the other (and has two or more words) counts as 0.9:
 * "Software Engineer" vs "Software Engineer, Backend".
 */
export function positionSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const A = positionTokens(a);
  const B = positionTokens(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const x of A) if (B.has(x)) common++;
  const dice = (2 * common) / (A.size + B.size);
  const smaller = Math.min(A.size, B.size);
  // An internship vs a full-time role, or senior vs not: different roles even if the rest agrees.
  for (const k of LEVEL_WORDS) if (A.has(k) !== B.has(k)) return Math.min(dice, 0.5);
  // Different levels ("Engineer I" vs "Engineer II").
  const lvA = [...A].filter((x) => LEVELS.has(x));
  const lvB = [...B].filter((x) => LEVELS.has(x));
  if (lvA.length && lvB.length && lvA.join() !== lvB.join()) return Math.min(dice, 0.5);
  if (common === smaller && smaller >= 2) return Math.max(dice, 0.9);
  return dice;
}

const LEVEL_WORDS = ["intern", "senior", "staff", "principal", "manager", "director"];
const LEVELS = new Set(["i", "ii", "iii", "iv"]);

/** Positions at or above this similarity are the same role. */
export const POSITION_MATCH = 0.75;

export type Candidate = { id: string; company_name: string; position: string; status: string; is_terminal?: boolean; last_activity_at?: Date | string | null };

export type MatchResult<C extends Candidate> =
  | { kind: "matched"; app: C; score: number }
  | { kind: "none"; reason: string }
  | { kind: "ambiguous"; reason: string; candidates: C[] };

/**
 * Picks the application an email is about. With a position: the best fuzzy
 * match at that company (open applications win ties). Without one: the only
 * open application at that company, if there is exactly one.
 */
export function matchApplication<C extends Candidate>(email: { company: string; position?: string | null }, apps: C[], aliases: AliasMap): MatchResult<C> {
  const key = companyKey(email.company, aliases);
  if (!key) return { kind: "none", reason: "No company name." };
  const atCompany = apps.filter((a) => companyKey(a.company_name, aliases) === key);
  if (!atCompany.length) return { kind: "none", reason: `No application at ${email.company}.` };

  const open = atCompany.filter((a) => !a.is_terminal);
  if (!email.position?.trim()) {
    if (atCompany.length === 1) return { kind: "matched", app: atCompany[0]!, score: 1 };
    if (open.length === 1) return { kind: "matched", app: open[0]!, score: 1 };
    return {
      kind: "ambiguous",
      reason: `${atCompany.length} applications at ${email.company}; send the position or applicationId.`,
      candidates: atCompany,
    };
  }

  const scored = atCompany
    .map((a) => ({ a, s: positionSimilarity(email.position, a.position) }))
    .filter((x) => x.s >= POSITION_MATCH)
    .sort((x, y) => y.s - x.s || Number(!!x.a.is_terminal) - Number(!!y.a.is_terminal) || time(y.a.last_activity_at) - time(x.a.last_activity_at));
  if (!scored.length) return { kind: "none", reason: `No application for "${email.position}" at ${email.company}.` };
  return { kind: "matched", app: scored[0]!.a, score: scored[0]!.s };
}

const time = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : 0);
