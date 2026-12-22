# Milestone 6: Application tracking (report)

**Dates:** 2026-12-21 → 2026-12-22
**Status:** Built and tested locally. Not pushed or deployed (waiting for Nathan's OK to push).

## Review card (Nathan: read only this part)

- **You can now:** give your AI the **Application tracking** prompt (Settings → Connect your AI). It reads your recent job emails with its own Gmail access and sends the app only message ids and one-line summaries. The app then updates your applications: OA / interview / offer / rejection statuses, new applications from "we received your application" emails, and leads marked Applied or Closed.
- **New Inbox page:** emails from real people waiting on your reply, each with an "Open in Gmail" link and Mark done (with undo). Company aliases (e.g. Twitch → Amazon) live there too.
- **30-day rule, automatic:** "Applied" with no word for more than 30 days becomes "Rejected", with a note. It's skipped when someone at that company has replied to your outreach.
- 🟨 **Try it:** connect Gmail in Claude, run the Application tracking prompt once, then check Applications and Inbox.
- 🟥 **Decide:** nothing. Approve the push when you're ready.
- **Tests:** all passing (unit, database and browser tests). Eval set: 17 of 17 made-up emails sorted correctly.
- **Files worth a look:** `packages/core/src/connector/tools/tracking.ts` (what each email does), `packages/core/src/tracking/match.ts` (matching), `packages/core/src/maintenance/auto-reject.ts` (30-day rule), `packages/core/src/prompts/tracking.ts` (the prompt), `apps/web/src/app/(app)/inbox/inbox-view.tsx`. Anything under `test/`, `eval/` or `e2e/` is tests.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Matching (`core/src/tracking/match.ts`) | Company names are compared without case, punctuation, legal suffixes ("Inc", "LLC") or ".com", and through the user's aliases (one hop). Positions are compared word by word after rewriting common spellings (SWE / SDE → software engineer, "new grad" / "university graduate" / "early career" → one word, years and job ids dropped). "Intern" vs not, "Senior" vs not, and level I vs II are never the same role. With no position, the email matches only if there's exactly one open application at that company. |
| Email-body guard (`tracking/body.ts`) | Refuses a summary over 300 characters, more than 3 lines, email headers (From:/Subject:), quoted replies ("> …", "On … wrote:"), forwarded messages, greeting or sign-off lines, or footer text ("Unsubscribe"). One bad summary refuses the whole batch, and nothing is saved. |
| Status rules (`tracking/rules.ts`) | A rejection closes any application that isn't already closed (an offer stays an offer). OA → interview → offer only move forward. A closed application reopens only if the app auto-rejected it and the company has now written back with progress. Confirmations, reply requests and other emails never change the status. |
| `get_applications` | Compact list (id, company, position, status, date applied, last activity), the user's aliases, and when the last tracking run finished. Optional `since`. |
| `record_email_events` | Up to 100 emails per call. Each comes back as `matched`, `created`, `unmatched` (with the reason) or `duplicate`. A matched email adds a dated event, updates last activity and maybe the status. An untracked confirmation adds an application (date = email date, status Applied, note "Added from email") and marks the matching lead Applied. An unmatched rejection closes the matching lead. `needs_reply` (or `needsReply: true` on any kind) adds an Inbox item. Every change also creates a notification (new application, status change or needs reply), never twice for the same email. The same message id is never recorded twice. Email addresses are stripped from the "from" label. |
| `save_company_alias` | alias → company, per user. |
| 30-day rule (`maintenance/auto-reject.ts`) | Runs in the existing morning cron. Status exactly "applied". Applied more than 30 whole days ago (date applied, else date added). No email from the company since applying other than the confirmation (no event and no Inbox item linked to it). No outreach at that company with status "replied". Sets "rejected", adds an "Assumed rejected" event, appends the note "Assumed rejected: no response in 30+ days (auto, <date>)" and notifies. Every query filters by user. |
| Application tracking prompt | The Gmail searches from spec §3.1 (confirmations, rejections, progress), with sent mail and promotions left out, starting from the last run (3 days on the first run, at most 14). What to ignore: job alerts, LeetCode, newsletters, bank, apartment and government "applications". Read before classifying ("Thank you for applying" is often a rejection). Match with aliases, send ids + one-line summaries only, flag people waiting on a reply, start_run/finish_run. Never send, never draft replies unless asked. |
| Inbox page | "Needs reply" list (who, company, received, summary, the linked application, Open in Gmail, Mark done with undo), done items from the last 30 days behind a toggle, and a Company aliases editor. |
| Applications timeline | Email events read as "Application received", "Rejection email", "Online assessment", "Interview", "Offer", "Email" and "Assumed rejected". |
| Eval set v2 (`core/eval/tracking/`) | 17 made-up emails, run with `pnpm eval:tracking` through `claude -p`. Real labelled emails go in `packages/core/eval-data/tracking/cases.json` (already git-ignored by the `eval-data/` rule) and run with `pnpm eval:tracking --private`, which prints only ids and verdicts. |

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| `core/test/unit/tracking.test.ts` (16) | Company normalizing and aliases, reworded positions match and different roles don't, ambiguity, status rules, the body detector accepts summaries and refuses 8 kinds of body | ✅ |
| `core/test/db/tracking.db.test.ts` (25) | Each email kind's effect, alias matching, Inbox items, create-from-confirmation + lead Applied, rejection → lead Closed, confirmation + rejection in one batch, duplicates (events, Inbox, created applications), body refusal saves nothing, input checks, run counts, isolation between users (including passing another user's application id), re-applying next cycle, reopening after auto-reject | ✅ |
| `core/test/db/auto-reject.db.test.ts` (7) | 31 days → rejected with note, event and notification; exactly 30 days left alone; created date used when no applied date; a later email or Inbox item blocks it; a replied outreach blocks it (via contact company or application), sent-only doesn't; other statuses untouched; other users untouched; second run changes nothing | ✅ |
| Whole core suite | Nothing else broke | ✅ 241/241 |
| `apps/web/e2e/m6.spec.ts` | Events posted through `/api/import` change the status and fill the Inbox; a pasted body is refused; Mark done, undo, done sticks after reload; aliases add/remove | ✅ 2/2 (run on a clean copy of the commit, since the shared working tree has other sessions' unfinished files) |

Evaluation set: **17 / 17 (100%)** after one label fix. The first run scored 16/17. The only miss was the offer email ("let us know your decision by January 10"): the AI said it needs a reply. That's right, so the label was changed, not the prompt.

### My own checks

- Posted 5 made-up emails through the real import link on a local server: an OA through an alias (Twitch → Amazon, "SDE 1" matched "Software Development Engineer I"), a "thank you for applying" rejection, a confirmation that created an application and marked its lead Applied, and two reply requests. All came back as expected, with run counts.
- Inbox page screenshot: both items, the linked application, Open in Gmail; Mark done moved one to the done list with an Undo bar. Test rows removed afterwards.

### Code review

No 🟥 findings. The reviewer confirmed the hard rules hold: no send tools, bodies refused, no AI calls, every query isolated by user.

| Finding | Severity | Outcome |
|---|---|---|
| A confirmation for next year's cycle ("New Grad 2027") could land on last year's rejected application, so the new one never appeared | 🟨 | Fixed: confirmations skip closed applications applied more than 60 days before the email. Test added |
| The Inbox alias editor and the connector normalized aliases differently, so the same alias could be saved twice | 🟨 | Fixed: both use `normalizeCompany` (new `@jhc/core/tracking` export) |
| `company` / `position` weren't checked for email text | 🟨 | Fixed: one line only, at most 120 / 200 characters. Test added |
| Reopening an auto-rejected application looked only at the newest rejection event | ⬜ | Fixed: never reopens if the company sent a real rejection. Tests added for both cases |
| No test for reopening an auto-rejected application | ⬜ | Fixed (test added) |
| Two batches at the same moment with the same message id could both update the status | ⬜ | Left: notifications are deduped and the status ends up the same |
| The 30-day rule's outreach check ignores aliases | ⬜ | Left as a known issue (below) |
| The all-users cron run isn't tested (tests always pass a user, because the local database is shared) | ⬜ | Left: the SQL filters by user in every join, and that was checked by reading |

## Nathan's hands-on QA

None required (D21). 🟨 Only you can check: running the prompt on your real Gmail and comparing the status changes with what you know happened this month.

## Database changes

No database changes. The tables this milestone uses (`inbox_items`, `company_aliases`, unique message id on `application_events`) were added in the M4–M9 foundation migration (0005).

## Decisions made

None new. The outreach exception uses outreach status "replied". Outreach has no separate "call booked" or "referred" status, and a referral moves the application itself to "Referred", which the 30-day rule never touches.

## Known issues and risks

- The 30-day rule's outreach check compares company names exactly (ignoring case and spaces), without aliases.
- Real-email eval (v2 with your own emails) not built yet: it needs your labelled emails in `packages/core/eval-data/tracking/cases.json`.
- An `other` email is stored as an event of type `manual` (the event type list has no "email" type). It shows as "Email" in the timeline.
- The "Open in Gmail" link opens the first signed-in Google account (`/u/0/`).

## Cost so far

No AI tokens on the app's side (D16). The eval ran on Nathan's Claude Code subscription.

## Notes for the next milestone

- M7's Daily run prompt already includes this prompt as Part A (via `asPart`).
- `CLASSIFY_RULES` in `prompts/tracking.ts` is the single source for the classify wording; the eval uses it.
