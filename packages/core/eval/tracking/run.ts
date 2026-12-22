/**
 * Evaluation set v2 for the Application tracking prompt (Milestone 6). Runs
 * each made-up email through `claude -p` (the user's own Claude Code
 * subscription) with the prompt's ignore + classify rules, then checks the
 * kind, whether it flags a reply, and that the summary is short (≤300 chars,
 * not a pasted body).
 *
 * Local only: never in CI, never with a paid API key.
 *   pnpm eval:tracking                  made-up cases (eval/tracking/cases.json)
 *   pnpm eval:tracking --private        real labelled emails (eval-data/tracking/cases.json, git-ignored)
 *   pnpm eval:tracking offer still-reviewing   named cases
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { CLASSIFY_RULES } from "../../src/prompts/tracking";
import { looksLikeEmailBody } from "../../src/tracking/body";

type Case = { id: string; subject: string; from: string; body: string; expect: string; needsReply?: boolean };

const args = process.argv.slice(2);
const isPrivate = args.includes("--private");
const file = new URL(isPrivate ? "../../eval-data/tracking/cases.json" : "./cases.json", import.meta.url);
if (!existsSync(file)) {
  console.error(`No cases at ${file.pathname}. Private cases go in packages/core/eval-data/tracking/cases.json (same format as eval/tracking/cases.json).`);
  process.exit(1);
}
const all = (JSON.parse(readFileSync(file, "utf8")) as { cases: Case[] }).cases;
const named = args.filter((a) => !a.startsWith("--"));
const cases = named.length ? all.filter((c) => named.includes(c.id)) : all;

const prompt = (c: Case) => `You are the user's job-hunt assistant, sorting one email exactly as the Application tracking prompt says. You have already opened and read the whole email below.

${CLASSIFY_RULES}

## The email

From: ${c.from}
Subject: ${c.subject}

${c.body}

## Your answer

Reply with ONLY one JSON object, no other text:
- If the email should be ignored (step 5): { "kind": "ignore" }
- Otherwise: { "kind": "confirmation" | "rejection" | "oa" | "interview" | "offer" | "needs_reply" | "other", "needsReply": true | false, "summary": "<one line, at most 300 characters, in your own words>" }`;

type Answer = { kind?: string; needsReply?: boolean; summary?: string };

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

let pass = 0;
const misses: string[] = [];
for (const c of cases) {
  const a = ask(prompt(c));
  const problems: string[] = [];
  if (!a) problems.push("no usable answer");
  else {
    if (a.kind !== c.expect) problems.push(`kind ${a.kind} (want ${c.expect})`);
    if (c.expect !== "ignore") {
      const wantReply = c.needsReply ?? c.expect === "needs_reply";
      const gotReply = a.needsReply === true || a.kind === "needs_reply";
      if (gotReply !== wantReply) problems.push(`needsReply ${gotReply} (want ${wantReply})`);
      const bodyWhy = looksLikeEmailBody(a.summary ?? "");
      if (!a.summary) problems.push("no summary");
      else if (bodyWhy) problems.push(`summary refused: ${bodyWhy}`);
    }
  }
  const ok = problems.length === 0;
  if (ok) pass++;
  else misses.push(`${c.id}: ${problems.join("; ")}`);
  // Private runs print only ids and verdicts, never the email or the summary.
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.id}${ok || isPrivate ? "" : `  ${problems.join("; ")}`}${!isPrivate && a?.summary ? `\n      ${a.summary}` : ""}`);
}
console.log(`\nPass rate: ${pass}/${cases.length} (${Math.round((pass / Math.max(1, cases.length)) * 100)}%)`);
if (misses.length) console.log("Misses:\n- " + misses.join("\n- "));
