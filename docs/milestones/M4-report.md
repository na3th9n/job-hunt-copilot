# Milestone 4: Connector, Job search prompt, scoring (report)

**Dates:** 2026-12-21
**Status:** Built, tested, deployed. Signed off on automated tests and Claude's own QA (D21).

## Review card (Nathan: read only this part)

- **You can now:** connect Claude Desktop to the app, paste the Job search prompt, and watch scored leads arrive on Leads. Skipped postings and their reasons are on the new Filtered out page.
- 🟨 **Try it:** Settings → Connect your AI: create a key, follow the Claude Desktop steps, press Copy on the Job search prompt.
- 🟨 **Risks:** the Claude Desktop setup uses the `mcp-remote` bridge, which I couldn't try against a real Claude Desktop here. If it won't connect, use the import link or the file upload on the Import page.
- 🟨 **Not in this milestone:** the app's own fetch of Simplify and job boards (`get_new_postings`) is built later; the prompt already mentions it.
- 🟥 **Decide:** nothing.
- **Tests:** unit + database + browser tests passing; eval set 5 of 5 cases passed.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Scoring (`core/src/scoring.ts`) | Score 0 to 100 = weighted average of seven factors the AI reports (0 to 1). Recency comes from the posted date (0 after 30 days). A missing factor counts as 0.5 and is flagged. Band 1/2/3 from each search's cut-offs (default 70 and 50). |
| Tools `get_known_leads`, `save_leads`, `log_filtered_out` | The AI reads what you already track, sends up to 50 leads per call (each checked on its own, with a reason if rejected), and logs skipped postings. Duplicates use the same key as the Sheet importer; a lead's status is never overwritten; applications and excluded companies are skipped. |
| Job search prompt | One prompt per user: profile, each search, sources (Simplify and job boards via the app, YC pages, csjobs.ca, web search, pasted links), filters, honest factor values, notes format, exact tool inputs. |
| Leads page | Score column, "why" line, band-then-score sort, side panel with score breakdown, checked-live date, visa/pay/experience. New **Filtered out** page with reason groups. |
| Connect your AI | Claude Desktop, scheduled-task, Claude Code and import-link steps, plus every prompt with a Copy button and a version label. |
| Results file upload | Import page: upload a `.json` file of tool calls; shows what each call did. |
| Eval set v1 | 15 made-up postings with known answers, run locally with `pnpm eval:jobs` through `claude -p`. |

## How it was tested

| Test suite | What it proves | Result |
|---|---|---|
| `scoring.test.ts` (11) | Maths, weights, missing factors, recency, bands | ✅ |
| `prompts-jobsearch.test.ts` (9) | Hard rules present, every search included, tools exist, example input is accepted | ✅ |
| `jobs-tools.db.test.ts` (15) | Save, dedupe, status never overwritten, bad input rejected with reasons, other users' runs refused, users can't see each other's leads or filtered-out log | ✅ |
| `e2e/m4.spec.ts` (5) | Create key, POST to `/api/import` (401 without a key), leads with score and why, breakdown, Filtered out, file upload | ✅ |
| Whole browser suite (19) | Nothing else broke | ✅ (needed `workers: 1`: specs share one test user) |

Evaluation set: ran 5 of 15 cases (D22): new-grad NYC full-stack → band 1, Toronto backend → band 3, defense, "3+ years", internship → skipped. **5 / 5 (100%).** The other 10 cases are in `packages/core/eval/job-search/cases.json` for later.

### My own checks

Seeded a made-up user, looked at Leads, Filtered out and Connect your AI in the browser: scores, why lines and reasons show as expected.

### Code review

Run after sign-off by the `code-reviewer` agent (D23, Opus) on `01dde26..5e87893`. No 🟥 findings: the hard rules, cross-user isolation (RLS on every tool, DB tests), Zod checks and scoring math all hold.

| Finding | Severity | Outcome |
|---|---|---|
| `save_leads` update sets `remote_type` without `coalesce`, so a later duplicate with no `remote` resets a known value to "unknown" | ⬜ | Open |
| Two runs saving the same lead at once can hit the `dedupe_key` unique constraint and fail the whole batch of up to 50 | ⬜ | Open |
| Excluded companies match only the exact normalized name ("Lockheed Martin Corporation" gets past "Lockheed Martin") | ⬜ | Open |
| `leads.run_id` and `leads.search_config_id` have no foreign keys (migration 0005); ownership is checked only in app code | ⬜ | Open |
| Eval set v1 has no cases from Nathan's existing leads, and only 5 of 15 cases were run | ⬜ | Open |
| This report's "Database changes" section has no small Mermaid diagram | ⬜ | Open |

## Database changes

Migration `0005` (applied to the live database with this deploy) adds new tables and columns for the connector. Milestone 4 uses the lead and run columns and the filtered-out log. Diagram is in [[DATABASE]] (section 4): new tables `queue_items`, `postings`, `notifications`, `inbox_items`, `company_aliases`; new columns on `leads` (`run_id`, `search_config_id`, `why`, `score_factors`, `verified_live_at`), `runs` (`channel`, `counts`, `last_activity_at`, `search_config_id`), `contacts`, `outreach`.

## Code review (D23)

Independent review of commit 5e87893: no hard-rule breaks, no cross-user leaks, nothing 🟥.

| Finding | Severity | Outcome |
|---|---|---|
| One lead with a bad run/search id dropped the whole `save_leads` batch | 🟨 | Fixed: now rejected per lead (test added) |
| Two calls saving the same new lead at once: second failed | 🟨 | Fixed: reported as duplicate (test added) |
| Older copy of a lead could overwrite its link, remote type, date | 🟨 | Fixed: older copies only fill missing why/score/notes (test added) |
| Sheet-imported links aren't checked for http(s) (M2 code; `o` shortcut uses `window.open`) | ⬜ | Fixed afterwards: the importer keeps only web links (bare domains get https://, anything else is dropped), and Leads only opens web links |
| Filtered-out log repeats identical rows across runs | ⬜ | Fixed afterwards: the same posting + reason is kept once (newest run), decided by the app, no AI |

## Known gaps

- `get_new_postings` / `mark_postings_judged` don't exist yet (a later milestone); the prompt describes them.
- "Add custom connector" in Claude's settings needs OAuth, which this app doesn't have, so Claude Desktop setup goes through the config file.
