# Milestone 7: Daily schedule + digest + shadow mode (report)

**Dates:** 2026-12-21 → 2026-12-22
**Status:** Done. Pushed and deployed 2026-12-22, CI green. Signed off by Claude (D21).

## Review card (Nathan: read only this part)

- **You can now:** schedule one **Daily run** prompt in Claude Desktop (Scheduled → New task). It tracks your applications, finds new jobs, then finishes queued work, in that order.
- **New Today page** (the app now opens on it): notifications newest first with Mark read and Mark all read, a run-health box that turns red when no run from your AI arrived in a day, a "Run my daily jobs now" button, and an on/off switch for the summary email.
- **Summary email:** sent right after your AI's daily run finishes, so you pick the time by choosing when the scheduled task runs. Only when something changed (new top leads, status changes, emails waiting on your reply, follow-ups due). No run that day = no email.
- **Shadow mode** (Runs → Shadow mode): upload the old Sheet's CSVs to see jobs found by both, by only the old task, or by only the app, plus application statuses that disagree. Nothing is saved.
- ✅ **Email setup done:** Resend account plus 4 settings on Vercel. The sender is `onboarding@resend.dev`, so emails only reach your own address until a domain is verified in Resend.
- 🟥 **Decide:** nothing. 🟨 Next: schedule the Daily run in Claude Desktop.
- **Tests:** all passing: 105 unit, 108 database, 6 web unit, 20 browser (smoke + M4 + M6 + M7). Code review: no must-fix findings.
- **Files worth a look:** `packages/core/src/maintenance/digest.ts` (notifications + email), `packages/core/src/prompts/daily.ts` (the Daily run prompt + setup steps), `apps/web/src/app/(app)/today/`, `apps/web/src/app/(app)/runs/shadow/compare.ts`, `apps/web/vercel.json`. Anything under `test/` or `e2e/` is tests.

---

*Everything below is reference, mainly for future sessions.*

## Setup Nathan must do (before the push is useful)

| Setting on Vercel | What to put |
|---|---|
| `CRON_SECRET` | Any long random string. Vercel sends it to the morning job automatically. |
| `RESEND_API_KEY` | From resend.com → API Keys (free plan: 100 emails a day). |
| `DIGEST_FROM` | e.g. `Job Hunt Copilot <digest@your-domain>`. Resend needs a domain you've verified there. Until then, `onboarding@resend.dev` works but only sends to the email you signed up to Resend with. |
| `NEXT_PUBLIC_APP_URL` | `https://job-hunt-copilot-theta.vercel.app` (it's also the default). |

`vercel.json` lives in `apps/web`, so the Vercel project's root folder must be `apps/web` (it is, if the earlier deploys work from there).

## What was built

| Piece | What it does |
|---|---|
| Daily run prompt (`core/src/prompts/daily.ts`) | Starts one overall `daily` run first and finishes it last (that finish triggers the email). One header, the hard rules **once**, how to connect, about the user, then Part A (the M6 Tracking prompt), Part B (the M4 Job search prompt) and Part C (the queue). Parts are composed at run time by `asPart()`, which removes their own copies of the shared blocks and pushes their headings down a level. If a part's prompt is missing, a short fallback is used. A "stop" inside a part ends only that part. |
| Setup steps (`dailySetupSteps`) | Claude Desktop: Scheduled → New task → Set up manually; daily at the time you want the email, run on this computer (the connector is set up in this computer's Claude Desktop config, so a cloud run can't reach it); Run now once; keep send tools off. Plus general steps for other AIs. Checked against Anthropic's current scheduled-task docs. |
| Notifications + digest (`core/src/maintenance/digest.ts`) | The morning cron builds notifications for every allow-listed user (every query filtered by user) and **sends no email**. The email goes out when the AI finishes a `daily` run: `finish_run` → `emailDigestAfterDailyRun` (in `connector/registry.ts`, after the run is saved). It's the user's own summary to their own sign-in address; the AI can't choose what's sent or to whom, so the connector still has no send tool. (1) New priority-1 leads from the AI since the last such notice: count + top 3 (company, role, location, link, why), once a day. Imported leads don't count. (2) "No run" warning when a search is on but no job_search / tracking / daily run arrived in 26 hours, once a day. (3) Follow-up due for sent outreach, once per due date. (4) After a daily run only: one email with every notification not yet emailed or read (last 7 days, "no run" warnings left out), only if there is one, then marks them emailed. M6's notices (new application, status change, needs reply, auto-rejected) are included. Respects the email on/off setting. Resend over plain `fetch` with an idempotency key. If Resend isn't set up, it skips and logs. |
| Cron (`apps/web/src/app/api/cron/daily/route.ts`, `vercel.json`) | Daily at 12:00 UTC (7am Toronto in winter, 8am in summer). No email. Refuses any request without `Authorization: Bearer $CRON_SECRET` (constant-time compare). Runs fetch → upkeep → auto-reject → digest and returns counts. |
| Today page | Notifications, run health (last job search, tracking, daily and app fetch run), "Run my daily jobs now" (same steps for you only, **no email**), summary email switch (`profiles.notification_prefs.digestEmail`). `/` now opens Today. |
| Runs page | Every run type with a readable name, how it arrived (connector / import link / file upload / app), counts, summary and steps. Live updates and Test run kept. Link to Shadow mode. |
| Shadow mode (`runs/shadow/`) | **CSV compare (recommended):** upload the Sheet's Job leads and/or Jobs tab. Leads are matched by normalized company + role against leads the app's AI saved in the date range (Sheet leads posted more than 20 days before the range are left out). The Jobs tab is compared with the app's application statuses. Nothing is saved. **From the app's data:** imported leads vs AI leads in the range, with its limits explained on the page. |

### Why there's a CSV compare

The app keeps one row per job (same company + role + location). So when both the old task and the app find the same job, only the first copy is stored. If the old task found it first, the AI's later save fills in the "why", and the page counts that as found by both. If the app found it first, the re-import silently skips the Sheet's copy, so it looks like "only the app". A re-import also never overwrites an application's status. Comparing the CSV directly avoids both problems.

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| `core/test/unit/digest.test.ts` | Email lists every item with full links, HTML is escaped, subject stays on one line, Resend call format, not-configured = null, failures don't throw, dates use the time zone | ✅ |
| `core/test/unit/prompts-daily.test.ts` | Hard rules exactly once with the real prompts; Part A then B then C with each part's content; works with no part prompts; setup steps | ✅ |
| `core/test/db/digest.db.test.ts` | Quiet day = no email; imported / lower-priority leads aren't news; busy day = 3 notices and **one** email with the right items; same day again = nothing new; next day the warning repeats but the follow-up doesn't; a fresh run stops the warning; read items aren't emailed; email off = no email; "Run now" mode never emails; no Resend = skipped and logged; failed send = retried next time; other users untouched | ✅ 12/12 |
| `web/.../runs/shadow/compare.test.ts` | Matching ignores case, punctuation and location; re-found counts as both; status differences | ✅ 6/6 |
| Email timing (in `digest.db.test.ts`) | Morning cron never emails; finishing a daily run through the connector emails right away; finishing a job search or tracking run sends nothing; a daily run with nothing new sends nothing | ✅ |
| `web/e2e/m7.spec.ts` | `/` opens Today; notifications newest first, mark read, mark all read (sticks after reload); red run health + email switch sticks; a run sent via `/api/import` shows on Runs ("via import link") and turns run health green; "Run my daily jobs now" adds the warning without emailing; shadow page loads | ✅ 6/6 |
| Full suites on a clean copy (HEAD + M7 files) | 105 unit, 108 database, 6 web unit, 20 browser (smoke + M4 + M6 + M7), lint, typecheck | ✅ |

No AI behavior changed beyond composing existing prompts, so there's no new eval run.

### My own checks

- Read the full composed Daily prompt (about 3,100 words): one hard-rules block, clean heading levels, Parts A/B/C in order.
- One screenshot each of Today (notifications, red run health, email switch) and Shadow mode: both look like the M1 plain style.
- `smoke.spec.ts` updated: `/` now goes to `/today`.

### Code review

| Finding | Severity | Outcome |
|---|---|---|
| Email sent at 6am Toronto (winter), before a 6:30am AI run, so leads arrived a day late | 🟨 | Fixed: the email now goes out right after the daily run (Nathan's choice, 2026-12-22) |
| Follow-up reminder repeated every day until the status changed | 🟨 | Fixed: once per due date |
| One-item subject could contain a line break | ⬜ | Fixed |
| "Other users untouched" test passes a user id; the all-users cron path has no isolation test | 🟨 | Known issue: an all-users test would write to every user in the shared local database. Every query is filtered by user (the reviewer checked). |
| "Run my daily jobs now" has no rate limit | ⬜ | Known issue: single user for now; revisit for friends (M9) |
| If marking items emailed fails after a send, they could be emailed again next day | ⬜ | Known issue, rare |

## Nathan's hands-on QA

Not needed (D21). Only Nathan can check (🟨, not blockers):

- 🟨 A real summary email arrives after a real daily run, once Resend is set up.
- 🟨 The Daily run works as a real Claude Desktop scheduled task with your connectors.
- 🟨 Shadow mode with your real Sheet exports over 1–2 weeks, then decide when to switch off the old task.

**Signed off:** ☑ by Claude, 2026-12-22 (CI green, deployed, cron active).

## Database changes

No database changes. (Notifications, run channels and counts came with the M4–M9 foundation migration.)

## Decisions made

- The summary email goes out right after the AI's daily run instead of at a fixed time, and never on a day without a run (Nathan, 2026-12-22). This refines D5.

## Known issues and risks

- 🟨 The email depends on Resend and a verified sending domain. Without a domain it can only reach the Resend account's own address.
- ⬜ Vercel Hobby allows daily crons only, and its timing can drift by up to an hour. Vercel now labels Cron Jobs "legacy" (moving to "Schedules"); ours is active, but it may need migrating later.
- ⬜ First deploy failed because `CRON_SECRET` had a trailing line break (my copy command); fixed and redeployed. Use `openssl rand -hex 32 | tr -d '\n'` for secrets.
- ⬜ Supabase free projects pause after a week without activity. The daily cron touches the database every day, which should keep it awake (ROADMAP's "also check").
- 🟨 The scheduled task only runs while Claude Desktop is open and the computer is awake, because the connector is local (no OAuth yet for Claude's "Add custom connector"). A missed day shows as a red warning on Today and in the email.
- ⬜ The Daily prompt is long (about 3,100 words) because it carries both full prompts. That's fine for Claude; it may be a lot for smaller AIs.

## Cost so far

No paid services. Resend free plan.

## Notes for the next milestone

- `buildDigests.withOptions({ sendEmail: false })` gives the digest step without email; the Today page's "Run now" uses it.
- M8's outreach follow-ups already appear in the digest (status `sent` + `follow_up_due`).
- Settings → Connect your AI could show `dailySetupSteps()` next to the Daily run prompt (it currently lists the prompt only).
