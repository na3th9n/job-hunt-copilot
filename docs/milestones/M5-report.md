# Milestone 5: More sources + lead upkeep (report)

**Dates:** 2026-12-21 → 2026-12-22
**Status:** Built and tested locally. Not pushed or deployed (waiting for Nathan's OK to push).

## Review card (Nathan: read only this part)

- **You can now:** paste a job link on Leads and your AI fills it in on its next run. The app also checks SimplifyJobs and your company job boards (Greenhouse, Ashby, Lever) by itself every morning, so your AI gets fresh postings without searching.
- **Tidying is automatic:** leads untouched for 30 days (or your search's own limit) become Expired. Leads that match an application become Applied. Skipped and On hold are never touched.
- 🟨 **Try it:** Leads → "Paste a job link". "Check job sources now" next to it runs the check right away.
- 🟨 **Risks:** if SimplifyJobs changes its page layout, the check fails loudly on the Runs page (it never fails silently).
- 🟥 **Decide:** nothing. Approve the push when you're ready.
- **Tests:** all passing (unit, database and browser). New eval cases: 3 of 4 passed (one borderline miss, see below).

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Job sources (`core/src/sources/`) | Reads the SimplifyJobs new-grad list (only the open Software Engineering and Data Science / AI / ML roles). "↳" means "same company as above". Closed (🔒) rows are skipped, and the 🇺🇸 / 🛂 / 🎓 flags are kept as fields. It also reads the public Greenhouse, Ashby and Lever job APIs. Everything is turned into one shape. |
| Quick filter (`prefilter.ts`) | Before your AI sees anything, drops obvious misfits using each search's own settings: excluded companies (search and profile), skip words, senior titles, internships and co-ops, titles with no matching word, postings older than the look-back, and wrong locations (loose matching: SF ↔ Bay Area, state codes for "United States", remote is fine unless the search is on-site only). When in doubt it keeps the posting, because the AI does the real judging. Jobs needing U.S. citizenship are **kept** and flagged, and your AI decides from your profile's work authorization (changed at Nathan's request, 2026-12-22). |
| Daily fetch (`maintenance/fetch.ts`) | Part of the existing morning cron. Each source is fetched once per run and shared, up to 8 at a time, with a 20-second limit each. One broken source never stops the others. Postings that are already leads (same key as everywhere else) or already applied to are skipped. New ones are saved as "new", at most 300 per user per day, newest first. A re-fetch never changes a posting's status. Each user gets a "fetch" run on the Runs page with counts, steps and any failed source. Runs cut off after 15 minutes are closed. |
| Connector tools | `get_new_postings` (optionally for one search, newest first, at most 100, each handed out once; ones not judged within 2 days come back) and `mark_postings_judged` (`ids` and `keptIds`). |
| Lead upkeep (`maintenance/upkeep.ts`) | Expiry, strictly older than the search's `expiryDays` (default 30), using the posted date, or the added date if there's no posted date. Applied matching on company (ignoring "Inc.", "LLC" and so on) plus role, which also links the application to the lead. Applied matching runs first, so a lead you applied to never expires. |
| Paste a job link | A box above the Leads table. It checks the link (a bare "jobs.example.com/…" gets https://), refuses links that are already queued or already a lead's link (ignoring tracking bits), and lists your recent links with their state ("Waiting for your AI", "Your AI is on it", "Done", "Couldn't read it" plus the AI's note). You can remove a link until it's picked up. |
| "Check job sources now" | A small link in the same box. Runs the fetch for you only, at most once every 2 minutes. |

### Small changes to M4 files

- `prompts/jobSearch.ts`: the two sentences about `get_new_postings` / `mark_postings_judged` now give the exact inputs (`searchId`, `limit`, `ids`, `keptIds`, `runId`) and say to call again while `remaining` > 0. The rest is unchanged.
- `connector/tools/core.ts` (`get_queue`): **bug fix.** Asking for 2 items could hand out all 5, because Postgres can re-run a `LIMIT … FOR UPDATE SKIP LOCKED` sub-select inside `UPDATE … WHERE id IN (…)`. It now uses a materialized CTE, the same as `get_new_postings`. The new test `queue-links.db.test.ts` caught it.
- `eval/job-search/cases.json`: 4 new cases (YC page, YC founding/senior, stale aggregator listing, Toronto via web search).

## Files worth a look

If you only open a few files in the changes tab, open these. Everything under `test/`, `fixtures/` and `e2e/` is tests.

- `packages/core/src/sources/prefilter.ts`: what the app throws away before your AI sees it (the rules most worth checking)
- `packages/core/src/maintenance/upkeep.ts`: when leads expire or become Applied
- `apps/web/src/app/(app)/leads/paste-link.tsx`: the Paste a job link box you'll see
- `packages/core/src/prompts/jobSearch.ts`: the 2 changed sentences in the prompt your AI reads

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| `sources-parsers.test.ts` (13) | Each source's parser against made-up copies of the real answers: "↳", closed rows, flags, tracking removed from links, age → date, errors for broken pages and boards | ✅ |
| `sources-prefilter.test.ts` (9) | Every filter rule, including the location aliases | ✅ |
| `postings.db.test.ts` (10) | Fetch saves per user, one fetch per source, already-a-lead skipped, failed board recorded on the run, the daily cap, status never reset, "kept" and the first posted date survive a re-fetch, each posting handed out once and only to its owner, the per-search filter, mark judged on your own postings only | ✅ |
| `upkeep.db.test.ts` (7) | Expiry exactly at the boundary (30 days stays, 30 days + 1 second expires), no-date leads, per-search expiry, skipped and on hold untouched, applied matching and linking, other users untouched, running twice changes nothing | ✅ |
| `queue-links.db.test.ts` (3) | Each pasted link handed out once and never past the limit, failed note kept, stuck links come back after a day, other users can't see or finish yours | ✅ |
| `e2e/m5.spec.ts` (2) | Paste a link → listed as waiting → still there after a reload → same link again refused, a lead's link refused | ✅ |
| Whole suites | Unit 153, database 116 on the shared working tree (includes other sessions' unfinished work); browser 21 of 21 (M2–M5 and smoke) on a clean copy | ✅ |

The browser suite can't build on the shared working tree right now, because another session's unfinished `companies/[name]` page fails `next build`. So I ran it on a clean copy: the last commit plus only the M5 files.

Evaluation set (new cases only, run locally through `claude -p`): **3 / 4 (75%).** Miss: `web-toronto-fullstack-newgrad` scored 70.25, which is band 1 because the cut-off is 70. I had expected band 2. It's borderline, and I kept my expectation rather than changing it to pass.

### My own checks

I ran the parsers against the real SimplifyJobs list (434 open roles read) and the real Stripe (Greenhouse), Linear (Ashby) and Palantir (Lever) boards. With default settings the quick filter kept 182 / 11 / 1 / 7. The kept roles are engineering roles; leftovers like "Data Insights Specialist" are for the AI to judge. Lever's `plaid` board no longer exists. A missing board is reported as a failed step and doesn't break the run.

### Code review

`code-reviewer` agent (D23) on the M5 files. No 🟥: the hard rules hold, every maintenance query filters by user, and board names can't point the fetch at another server.

| Finding | Severity | Outcome |
|---|---|---|
| Boards fetched one after another (20 s each) could push the daily cron past its 300 s limit, leaving runs stuck as "running" | 🟨 | Fixed: up to 8 in parallel, and runs stuck over 15 min are closed |
| A re-fetch replaced `details`, wiping the AI's `kept` flag | 🟨 | Fixed: details are merged (test added) |
| Applied matching ignores location (two cities of the same role both become Applied) | 🟨 | Left: applications have no location column, so this is intended |
| SimplifyJobs apply link not checked for http(s) | ⬜ | Fixed: only web links are kept |
| SimplifyJobs posted dates (from "age") shift on every fetch | ⬜ | Fixed: the first date seen is kept (test added) |
| The browser's own link check blocked the friendly error and refused bare links like "jobs.example.com/…" (found by the browser test, not the review) | 🟨 | Fixed: the app's own check is used |
| Two "Check now" clicks at the same moment both run | ⬜ | Left: low impact, the daily cap still mostly holds |
| `filteredOut` counts a posting once per search | ⬜ | Left: summary numbers only |

## QA checklist (run by Claude, D21)

- [x] Paste a link: queued and listed (browser test)
- [x] Same link again, with tracking bits: refused (browser test)
- [x] A lead's own link: refused (browser test)
- [x] Fetch with a failing board: other sources still saved, failure shown on the run (database test)
- [x] Expiry boundary and Skipped / On hold untouched (database test)
- 🟨 Only Nathan: run the Job search prompt in Claude Desktop and check that `get_new_postings` postings arrive as leads; paste a real link and see it filled in after the next run.

## Database changes

No database changes. `postings` and `queue_items` already existed (migration 0005, with Row Level Security).

## Decisions made

None new. This milestone implements D19 (the app fetches the job sources that need no AI).

## Known issues and risks

- Ashby and Lever don't give the company name, so it's made from the board name ("open-ai" → "Open Ai"). The AI sees the real name on the posting.
- If the SimplifyJobs README layout changes, the fetch fails with "no readable rows" on the Runs page rather than silently finding nothing.
- The `get_queue` fix touched a shared M4-era file. Behavior is the same except that the limit is now honored.

## Cost so far

The eval was 4 `claude -p` calls on Nathan's subscription. No paid services.

## Notes for the next milestone

- `fetchSourcesWith(sql, { fetchImpl, dailyCap })` makes the fetch testable without the network. The fixtures are in `packages/core/test/fixtures/sources/`.
- Postings have `details.searchIds` (which searches kept them) and, once judged, `details.kept`.
