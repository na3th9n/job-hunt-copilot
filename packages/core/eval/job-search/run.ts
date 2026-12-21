/**
 * Evaluation set v1 for the Job search prompt (spec §12.3). Runs each made-up
 * posting through `claude -p` (the user's own Claude Code subscription) with
 * the prompt's judging rules, then checks keep/skip and the band.
 *
 * Local only: never in CI, never with a paid API key.
 *   pnpm eval:jobs            all cases
 *   pnpm eval:jobs 5          the first 5 cases
 *   pnpm eval:jobs ny-fullstack-newgrad defense-drones   named cases
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { DEFAULT_WEIGHTS, SCORE_FACTORS } from "@jhc/shared";
import { computeScore } from "../../src/scoring";
import { judgingRules } from "../../src/prompts/jobSearch";

type Case = { id: string; posting: string; expect: "keep" | "skip"; band?: number; reason?: string };
const data = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as {
  profile: string;
  search: { maxYears: number; locations: string[]; excludedIndustries: string[]; minComp: number | null };
  today: string;
  cases: Case[];
};

const args = process.argv.slice(2);
const limit = args.length === 1 && /^\d+$/.test(args[0]!) ? Number(args[0]) : null;
const named = args.filter((a) => !/^\d+$/.test(a));
const cases = named.length ? data.cases.filter((c) => named.includes(c.id)) : data.cases.slice(0, limit ?? undefined);

const prompt = (posting: string) => `You are judging one job posting for a user, exactly as the Job search prompt says. Today is ${data.today}.

## About the user

${data.profile}

${judgingRules(data.search)}

## The posting

${posting}

## Your answer

Reply with ONLY one JSON object, no other text:
- If a filter applies: { "decision": "skip", "reason": "<short reason>" }
- Otherwise: { "decision": "keep", "factors": { "skill_fit": 0-1, "company_tier": 0-1, "location": 0-1, "reachability": 0-1, "experience": 0-1, "comp": 0-1 } }
(Leave out recency: the app works it out. Nobody has been contacted, so reachability is 0.2 unless the posting says otherwise.)`;

type Answer = { decision?: string; reason?: string; factors?: Record<string, number> };

function ask(text: string): Answer | null {
  const r = spawnSync("claude", ["-p", "--output-format", "text", "--tools", "", "--no-session-persistence"], { input: text, encoding: "utf8", timeout: 180_000 });
  if (r.status !== 0) return null;
  const m = r.stdout.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]) as Answer;
  } catch {
    return null;
  }
}

function postedDaysAgo(posting: string): number | null {
  if (/posted today/i.test(posting)) return 0;
  if (/posted yesterday/i.test(posting)) return 1;
  const m = posting.match(/posted (\d+) days? ago/i);
  return m ? Number(m[1]) : null;
}

let pass = 0;
const misses: string[] = [];
for (const c of cases) {
  const a = ask(prompt(c.posting));
  let ok = false;
  let detail = "no usable answer";
  if (a?.decision === c.expect) {
    if (c.expect === "skip") {
      ok = true;
      detail = `skip (${a.reason ?? ""})`;
    } else {
      const days = postedDaysAgo(c.posting);
      const postedAt = days == null ? null : new Date(new Date(data.today).getTime() - days * 86_400_000);
      const factors = Object.fromEntries(SCORE_FACTORS.filter((f) => typeof a.factors?.[f] === "number").map((f) => [f, a.factors![f]!]));
      const s = computeScore({ factors, weights: DEFAULT_WEIGHTS, postedAt, now: new Date(data.today) });
      ok = s.band === c.band;
      detail = `keep, score ${s.score} → band ${s.band} (want ${c.band})`;
    }
  } else if (a) detail = `${a.decision} but wanted ${c.expect}${a.reason ? ` (${a.reason})` : ""}`;
  if (ok) pass++;
  else misses.push(`${c.id}: ${detail}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.id}  ${detail}`);
}
console.log(`\nPass rate: ${pass}/${cases.length} (${Math.round((pass / Math.max(1, cases.length)) * 100)}%)`);
if (misses.length) console.log("Misses:\n- " + misses.join("\n- "));
