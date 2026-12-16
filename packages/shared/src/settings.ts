/**
 * Search settings (spec §6.8, D7) and profile shapes. The same schemas check
 * what the settings forms save and, from M4, what the connector serves to the
 * user's AI.
 */
import { z } from "zod";

const line = z.string().trim().min(1).max(200);
const lines = (max = 50) => z.array(line).max(max);

export const SOURCES = ["simplify", "ats", "yc", "csjobs", "web"] as const;
export const Source = z.enum(SOURCES);
export type Source = z.infer<typeof Source>;

export const SOURCE_LABELS: Record<Source, string> = {
  simplify: "SimplifyJobs new-grad list",
  ats: "Company job boards (Greenhouse, Ashby, Lever)",
  yc: "Y Combinator company pages",
  csjobs: "csjobs.ca (Toronto)",
  web: "Web search",
};

export const SENIORITY = ["new_grad", "junior", "engineer_1", "founding"] as const;
export const SENIORITY_LABELS: Record<(typeof SENIORITY)[number], string> = {
  new_grad: "New grad",
  junior: "Junior",
  engineer_1: "Engineer I",
  founding: "Founding engineer",
};

/** Score factors (spec §4.2, D4). Each factor is 0–1; the weight says how much it counts. */
export const SCORE_FACTORS = ["skill_fit", "company_tier", "location", "recency", "reachability", "experience", "comp"] as const;
export type ScoreFactor = (typeof SCORE_FACTORS)[number];
export const SCORE_FACTOR_LABELS: Record<ScoreFactor, string> = {
  skill_fit: "Skill fit",
  company_tier: "Company tier",
  location: "Location",
  recency: "Recency",
  reachability: "Reachability",
  experience: "Experience match",
  comp: "Pay",
};

/**
 * Default weights (proposed for D4, tunable per search). Skill fit and company
 * tier count most; recency least, since the old rules over-weighted it.
 */
export const DEFAULT_WEIGHTS: Record<ScoreFactor, number> = {
  skill_fit: 3,
  company_tier: 3,
  location: 2,
  recency: 1,
  reachability: 1,
  experience: 2,
  comp: 1,
};

const weight = z.number().min(0).max(10);

/** "greenhouse/stripe", "ashby/linear", "lever/plaid" */
export const AtsBoard = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(greenhouse|ashby|lever)\/[a-z0-9][a-z0-9._-]{0,80}$/, 'Use the form "greenhouse/company", "ashby/company" or "lever/company"');

export const SearchSettings = z
  .object({
    tracks: lines(20).default([]),
    includeKeywords: lines(50).default([]),
    excludeKeywords: lines(50).default(["senior", "staff", "principal", "lead", "manager", "intern"]),
    seniority: z.array(z.enum(SENIORITY)).default(["new_grad", "junior", "engineer_1"]),
    maxYearsExperience: z.number().int().min(0).max(10).default(2),
    locations: lines(30).default([]),
    remote: z.enum(["any", "onsite_or_hybrid", "remote_only"]).default("any"),
    sources: z.array(Source).min(1, "Pick at least one source").default(["simplify", "ats", "yc", "web"]),
    atsBoards: z.array(AtsBoard).max(200).default([]),
    schedule: z
      .object({
        frequency: z.enum(["daily", "weekly", "manual"]).default("daily"),
        time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM")
          .default("07:00"),
      })
      .default({ frequency: "daily", time: "07:00" }),
    lookbackDays: z.number().int().min(1).max(60).default(7),
    expiryDays: z.number().int().min(1).max(120).default(30),
    maxLeadsPerRun: z.number().int().min(1).max(200).default(25),
    excludedIndustries: lines(50).default(["Defense"]),
    excludedCompanies: lines(500).default([]),
    minComp: z.number().int().min(0).max(1_000_000).nullable().default(null),
    weights: z.object(Object.fromEntries(SCORE_FACTORS.map((f) => [f, weight])) as Record<ScoreFactor, typeof weight>).default(DEFAULT_WEIGHTS),
    /** Score (0–100) needed for band 1 and band 2; anything lower is band 3. */
    bands: z
      .object({ band1: z.number().min(0).max(100), band2: z.number().min(0).max(100) })
      .refine((b) => b.band1 > b.band2, "Band 1 must need a higher score than band 2")
      .default({ band1: 70, band2: 50 }),
    customInstructions: z.string().max(4000).default(""),
  })
  .strict();

export type SearchSettings = z.infer<typeof SearchSettings>;
export type SearchSettingsInput = z.input<typeof SearchSettings>;

/** Default settings for a new search, filled from the user's profile where possible. */
export function defaultSearchSettings(profile?: {
  tracks?: string[];
  targetLocations?: string[];
  excludedIndustries?: string[];
  excludedCompanies?: string[];
  minComp?: number | null;
}): SearchSettings {
  return SearchSettings.parse({
    tracks: profile?.tracks?.slice(0, 20) ?? [],
    locations: profile?.targetLocations?.slice(0, 30) ?? [],
    ...(profile?.excludedIndustries?.length ? { excludedIndustries: profile.excludedIndustries } : {}),
    excludedCompanies: profile?.excludedCompanies ?? [],
    minComp: profile?.minComp ?? null,
  });
}

export const ProofPoint = z.object({
  name: line,
  oneLiner: z.string().trim().min(1).max(500),
  whenToUse: z.string().trim().max(300).default(""),
});

export const ProfileInput = z
  .object({
    name: z.string().trim().max(120).nullable(),
    school: z.string().trim().max(200).nullable(),
    gradDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    visaNotes: z.string().trim().max(1000).nullable(),
    tracks: lines(20),
    strengths: lines(30),
    stack: lines(50),
    proofPoints: z.array(ProofPoint).max(20),
    targetLocations: lines(30),
    excludedIndustries: lines(50),
    excludedCompanies: lines(500),
    minComp: z.number().int().min(0).max(1_000_000).nullable(),
    startDateConstraints: z.string().trim().max(500).nullable(),
    outreachStyle: z.string().trim().max(2000).nullable(),
  })
  .strict();
export type ProfileInput = z.infer<typeof ProfileInput>;

export const SearchConfigName = z.string().trim().min(1, "Give the search a name").max(80);
