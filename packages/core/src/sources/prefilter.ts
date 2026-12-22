/**
 * A cheap first pass over fetched postings, from the search's own settings, so
 * the user's AI only sees plausible ones. It errs on the side of keeping: the
 * AI does the real judging. Returns null to keep, or the reason it was dropped.
 */
import type { SearchSettings } from "@jhc/shared";
import { normalize } from "../import/parse";
import type { SourcePosting } from "./types";

export type DropReason = "excluded_company" | "excluded_keyword" | "not_a_match" | "seniority" | "intern" | "location" | "too_old" | "citizenship";

export type PrefilterOptions = {
  now: Date;
  /**
   * Drop postings marked "U.S. citizenship required". Off by default (Nathan, 2026-12-22): they are kept,
   * flagged in details.citizenshipRequired, and the user's AI decides from the profile's work authorization.
   */
  skipCitizenshipRequired?: boolean;
  /** Extra companies to skip (e.g. the profile's excluded companies). */
  excludedCompanies?: string[];
};

/** Used when the search has no "title must include" words: roles the app is for. */
export const DEFAULT_ROLE_WORDS = [
  "engineer",
  "engineering",
  "developer",
  "software",
  "swe",
  "sde",
  "programmer",
  "data",
  "machine learning",
  "ml",
  "ai",
  "scientist",
  "research",
  "full stack",
  "fullstack",
  "frontend",
  "front end",
  "backend",
  "back end",
  "devops",
  "infrastructure",
  "platform",
  "mobile",
  "ios",
  "android",
];

const SENIOR =
  /\b(senior|sr|staff|principal|lead|leader|manager|director|head|vp|vice president|architect|distinguished|fellow|chief|(engineer|developer|scientist|swe|sde|level|l)\s*(ii|iii|iv|v|[2-9]))\b/;
const INTERN = /\b(intern|interns|internship|co op|coop|apprentice|apprenticeship)\b/;
const FOUNDING = /\bfounding\b/;
const REMOTE = /\bremote\b|\banywhere\b/;

/** Whole-word (or whole-phrase) match on normalized text. */
function hasWord(haystack: string, word: string): boolean {
  const w = normalize(word);
  if (!w) return false;
  return ` ${haystack} `.includes(` ${w} `);
}

const ALIASES: Record<string, string[]> = {
  "san francisco": ["sf", "bay area", "san francisco"],
  sf: ["sf", "bay area", "san francisco"],
  "bay area": ["sf", "bay area", "san francisco", "palo alto", "mountain view", "san jose", "sunnyvale", "menlo park", "oakland", "redwood city", "san mateo"],
  "new york": ["nyc", "new york"],
  nyc: ["nyc", "new york"],
  "los angeles": ["la", "los angeles"],
  "washington dc": ["dc", "washington dc", "washington d c"],
};

const US_STATES =
  "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc".split(" ");
const CA_PROVINCES = "on bc qc ab mb sk ns nb nl pe yt nt nu".split(" ");
const COUNTRY: Record<string, { words: string[]; codes: string[] }> = {
  "united states": { words: ["united states", "usa", "us", "u s", "u s a"], codes: US_STATES },
  usa: { words: ["united states", "usa", "us", "u s", "u s a"], codes: US_STATES },
  us: { words: ["united states", "usa", "us", "u s", "u s a"], codes: US_STATES },
  canada: { words: ["canada"], codes: CA_PROVINCES },
};

/** Loose: does one wanted location (from settings) plausibly match the posting's location text? */
export function locationMatches(postingLocation: string, wanted: string): boolean {
  const loc = normalize(postingLocation);
  const w = normalize(wanted.replace(/^remote\s*(in|[-–(:])?\s*/i, ""));
  if (!w) return true;
  if (loc.includes(w)) return true;
  // First part of "Toronto, ON" → "toronto"
  const head = normalize(wanted.split(/[,(]/)[0]);
  if (head && head.length > 2 && hasWord(loc, head)) return true;
  for (const alias of ALIASES[head] ?? ALIASES[w] ?? []) if (hasWord(loc, alias)) return true;
  const country = COUNTRY[w];
  if (country) {
    if (country.words.some((cw) => hasWord(loc, cw))) return true;
    // "Austin, TX" → state code after a comma
    const parts = postingLocation.split(/[;\n]/);
    for (const p of parts) {
      const code = normalize(p.split(",")[1] ?? "");
      if (country.codes.includes(code)) return true;
    }
  }
  return false;
}

export function prefilter(p: SourcePosting, s: SearchSettings, opts: PrefilterOptions): DropReason | null {
  const company = normalize(p.company);
  const title = normalize(p.title);

  const excluded = [...s.excludedCompanies, ...(opts.excludedCompanies ?? [])].map(normalize).filter(Boolean);
  if (excluded.includes(company)) return "excluded_company";

  if (opts.skipCitizenshipRequired === true && p.details.citizenshipRequired === true) return "citizenship";

  const include = s.includeKeywords.map(normalize).filter(Boolean);
  const wantsIntern = include.some((w) => INTERN.test(w));
  const wantsFounding = s.seniority.includes("founding") || include.some((w) => FOUNDING.test(w));

  if (s.excludeKeywords.some((k) => hasWord(title, k))) return "excluded_keyword";
  if (!wantsIntern && INTERN.test(title)) return "intern";
  if (SENIOR.test(title) && !include.some((w) => SENIOR.test(w))) return "seniority";
  if (!wantsFounding && FOUNDING.test(title)) return "seniority";

  const words = include.length ? include : DEFAULT_ROLE_WORDS;
  if (!words.some((w) => hasWord(title, w))) return "not_a_match";

  if (p.postedAt && p.postedAt.getTime() < opts.now.getTime() - s.lookbackDays * 86_400_000) return "too_old";

  if (p.location) {
    const loc = normalize(p.location);
    const remote = REMOTE.test(loc) || p.details.remote === true || /remote/i.test(String(p.details.workplaceType ?? ""));
    if (s.remote === "remote_only" && !remote) return "location";
    if (s.locations.length && !(remote && s.remote !== "onsite_or_hybrid") && !s.locations.some((w) => locationMatches(p.location!, w))) {
      return "location";
    }
  }
  return null;
}
