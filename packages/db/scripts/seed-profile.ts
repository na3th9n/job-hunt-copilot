// Fills in a user's profile and tracks from a JSON file (spec §9).
//
// Usage: pnpm db:seed-profile                       -> docs/private/owner-profile.json for ADMIN_EMAIL
//        pnpm db:seed-profile <file.json> [email]
//
// The owner's real file lives in docs/private/ (git-ignored). The repo only
// has a made-up example: packages/db/scripts/profile.example.json.
// Re-running it overwrites the profile with the file's contents.
import "./env";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

type ProfileFile = {
  name?: string;
  school?: string;
  gradDate?: string;
  visaNotes?: string;
  strengths?: string[];
  stack?: string[];
  proofPoints?: Array<{ name: string; oneLiner: string; whenToUse: string }>;
  targetLocations?: string[];
  excludedIndustries?: string[];
  excludedCompanies?: string[];
  minComp?: number | null;
  startDateConstraints?: string | null;
  outreachStrategy?: Record<string, unknown>;
  tracks?: Array<{ key: string; label: string }>;
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
// pnpm runs this from packages/db; resolve a relative path against where the command was typed.
const file = process.argv[2]
  ? path.resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2])
  : path.join(root, "docs/private/owner-profile.json");
const email = (process.argv[3] ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
if (!email.includes("@")) throw new Error("Pass an email or set ADMIN_EMAIL in .env.local");

const p = JSON.parse(readFileSync(file, "utf8")) as ProfileFile;
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  const [user] = await sql`select id from auth.users where lower(email) = ${email}`;
  if (!user) throw new Error("No account with that email yet. Sign in to the app once first.");
  const id = user.id as string;
  await sql.begin(async (tx) => {
    await tx`
      insert into public.profiles (user_id, name, school, grad_date, visa_notes, strengths, stack, proof_points,
        target_locations, excluded_industries, excluded_companies, min_comp, start_date_constraints, outreach_strategy)
      values (${id}, ${p.name ?? null}, ${p.school ?? null}, ${p.gradDate ?? null}, ${p.visaNotes ?? null},
        ${p.strengths ?? []}, ${p.stack ?? []}, ${tx.json(p.proofPoints ?? [])}, ${p.targetLocations ?? []},
        ${p.excludedIndustries ?? []}, ${p.excludedCompanies ?? []}, ${p.minComp ?? null},
        ${p.startDateConstraints ?? null}, ${tx.json((p.outreachStrategy ?? {}) as never)})
      on conflict (user_id) do update set
        name = excluded.name, school = excluded.school, grad_date = excluded.grad_date, visa_notes = excluded.visa_notes,
        strengths = excluded.strengths, stack = excluded.stack, proof_points = excluded.proof_points,
        target_locations = excluded.target_locations, excluded_industries = excluded.excluded_industries,
        excluded_companies = excluded.excluded_companies, min_comp = excluded.min_comp,
        start_date_constraints = excluded.start_date_constraints, outreach_strategy = excluded.outreach_strategy,
        updated_at = now()`;
    for (const [rank, t] of (p.tracks ?? []).entries()) {
      await tx`
        insert into public.tracks (user_id, key, label, rank) values (${id}, ${t.key}, ${t.label}, ${rank + 1})
        on conflict (user_id, key) do update set label = excluded.label, rank = excluded.rank`;
    }
  });
  console.log(`Profile seeded for ${email.replace(/^(.).*@/, "$1***@")} from ${path.basename(file)}`);
} finally {
  await sql.end();
}
