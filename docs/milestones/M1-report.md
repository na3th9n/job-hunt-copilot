# Milestone 1: Foundation (report)

**Dates:** 2026-12-09 → 2026-12-11
**Status:** ✅ Done. Signed off by Nathan on 2026-12-11. Live URL: https://job-hunt-copilot-theta.vercel.app.

## Review card (Nathan: read only this part)

- **You can now:** sign in with Google (allow-list, you're admin), click through an empty app shell, and press **Test run** on Runs to watch a background job tick through its steps live.
- ✅ **Pushed:** public repo https://github.com/na3th9n/job-hunt-copilot, CI green.
- ✅ **Deployed:** web app on Vercel (https://job-hunt-copilot-theta.vercel.app), test job on Trigger.dev production.
- ✅ **Live check:** Google sign-in works; a Test run on the live site moved through all 4 steps to succeeded with no refresh.
- 🟥 **Test:** the QA checklist below on the live URL (about 15 min), once it's deployed.
- 🟥 **Decide:** nothing new.
- 🟨 **Risks:** Supabase pauses after a week of no activity; Google sign-in stays in "Testing" mode (fine for now).
- **Tests:** 149 passing (20 unit, 117 RLS + job, 6 browser, 6 secret-scan checks). No AI yet, so no eval set.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Monorepo | pnpm + Turborepo: `apps/web`, `packages/db`, `packages/core`, `packages/shared`. (`apps/extension` comes in M9.) |
| Database schema | All 15 tables from spec §5, plus `allow_list`, `tracks` and `application_statuses` (D6, D12). Drizzle migrations in `packages/db/migrations`. Applied to the hosted Supabase project. |
| Row Level Security | Owner-only policy on all 14 user-owned tables, gated by the allow-list (`0001_rls.sql`). Shared `companies` and statuses are read-only. `gmail_tokens` is server-only. |
| Sign-in | Google through Supabase. `/not-invited` for accounts not on the list. `pnpm db:seed-admin` adds the admin from `.env.local`. |
| App shell | Next.js 16.5 with plain Tailwind (styling waits for O1). Leads, Applications, Outreach, Runs, Settings, sign-out. |
| Job runner | Trigger.dev `test-run` task → `executeTestRun` in `packages/core` → progress in `runs.steps` → Supabase Realtime → Runs page. |
| CI | `.github/workflows/ci.yml`: typecheck, lint, unit tests; local Supabase in Docker + RLS/job tests + Playwright; gitleaks over the full history + hook test. |
| Secret scanning | `.gitleaks.toml` (default rules + Supabase, Trigger.dev and Postgres-URL rules), and a pre-commit hook (`.githooks/pre-commit`) that also blocks `.env*` files, `docs/private/` and the owner's email. |
| Docs | `OVERVIEW.md` (with diagram), `STATUS.md`, DECISIONS D11–D13 (incl. free-tier check). |

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| RLS isolation (`packages/db/test/db`, 114 tests) | For **every** user-owned table: A sees only A's rows, can't update, delete or re-own B's rows; outsiders and signed-out users see nothing. Also: RLS is on for every table, every table is classified, composite keys stop linking to another user's rows, unconfirmed emails get no access, `gmail_tokens` is unreadable, companies are read-only. | ✅ 114/114 |
| Mutation check (manual) | Broke the `leads` policy, then switched RLS off on `runs`: the suite went red each time (6 and 8 failures), then green again once restored. | ✅ |
| Schema | Migrations apply to an empty DB and re-run cleanly (also ran twice against local and once against hosted). Schema lists match spec §5. | ✅ |
| Job (`packages/core`) | Test run ends as `succeeded` with every step done; a forced failure ends as `failed` with the error saved; a missing run row fails loudly. Run in memory and against the local Supabase. | ✅ 6/6 |
| Playwright smoke (`apps/web/e2e`) | Signed-out → sign-in page; allow-listed user sees their name and every nav page loads; Runs page connects to live updates; **a run's progress appears without a refresh**; not-invited user is refused; sign-out works. | ✅ 6/6 |
| Secret scan (`scripts/test-secret-scan.sh`) | Fake AWS, Supabase, Trigger.dev and Postgres-URL secrets and a `.env.local` are all blocked; a clean commit goes through. | ✅ 6/6 |
| CI on GitHub | All of the above on every push. | ✅ green (the first run caught a type error that a stale local cache hid; fixed) |

### My own checks

- Applied the migrations to the hosted Supabase project (it was empty) and allow-listed the admin email there.
- Built the production web app; typecheck and lint are clean.
- Scanned all files for the first commit: no secrets, no email addresses, no Supabase/Trigger.dev project IDs.
- Added the live URL to Supabase (Site URL + redirect URLs) and to the Google OAuth client's JavaScript origins. Signed in on the live site with Google: the shell shows the owner's name and the Admin label.
- Pressed Test run on the live site: queued → 4 steps → succeeded, live. The first try exposed a real bug (below), now fixed and covered by a new browser test.
- Deployed: Vercel builds from `main` automatically; the Trigger.dev production deploy copies `SUPABASE_URL` / `SUPABASE_SECRET_KEY` into Trigger.dev itself (`syncEnvVars` in `trigger.config.ts`). Checked the live URL: signed-out visitors are redirected to `/login`.
- Ran the real job path locally: Trigger.dev (dev mode) picked up the job and the `runs` row moved queued → running → 4/4 steps → succeeded. This found a silent failure (updating a missing run did nothing), now fixed and tested.

## Nathan's hands-on QA (required)

Do these on the **live URL**. Tick each one, or write what went wrong.

- [x] 1. Open the live URL in a private window: you're sent to the sign-in page.
- [x] 2. Sign in with your Google account: you land on the app shell and see your name.
- [x] 3. Sign in with a Google account that is **not** on the allow-list: it's refused ("You're not invited yet").
- [x] 4. Click every page in the nav (Leads, Applications, Outreach, Runs, Settings): each one loads, no error screens.
- [x] 5. Go to Runs and press **Test run**: a new run appears, moves through its steps live without a refresh, and ends as succeeded.
- [x] 6. Refresh the page: the finished run is still listed.
- [x] 7. Sign out, then sign back in: everything still works.
- [x] 8. Open the GitHub repo while signed out: code and docs are there, and **no** `.env` files, `docs/private/` or personal details. (Checked by a separate session on 2026-12-11: all branches and full history clean. The owner's email was in the author line of the first 13 commits; new commits use the GitHub noreply address.)
- [x] 9. Open `docs/OVERVIEW.md` in Obsidian: it makes sense to you (tell me anything unclear).

Note for step 3: Google OAuth is in Testing mode, so Google itself may block an account that isn't a test user before it reaches the app. Either result counts as "refused".

**Signed off by Nathan:** yes, date: Dec 11th, 2026

## Decisions made

- [D11](../DECISIONS.md): Next.js 16 with Cache Components off for now.
- [D12](../DECISIONS.md): database conventions (`user_id` everywhere, composite keys, allow-list needs a confirmed email).
- [D13](../DECISIONS.md): free-tier limits, re-checked.

## Known issues and risks

- **Fixed during deploy:** live updates silently did nothing in the browser. The Realtime channel could join before the user's login token was attached, so the database's security rules (correctly) sent it nothing. The page now attaches the token first. The old smoke test only checked "connected", so it missed this; the new test checks that a change actually shows up.
- **Vercel preview deployments use the production Trigger.dev key**, so a Test run on a preview link runs in production. Harmless for the test job; give previews their own key before real pipelines (M4).
- One leftover run from Dec 10 (started from the dev environment, never picked up) is marked **cancelled**.

- **Supabase pauses** after a week without activity (free tier). Until the daily run starts (M7), un-pause it in the dashboard if needed.
- **Email/password sign-up** is on by default in the hosted Supabase project. It can't get past the allow-list (it needs a confirmed, listed email), but switching it off in Supabase → Authentication → Providers → Email is tidier. 🟨
- **The live URL is `job-hunt-copilot-theta.vercel.app`**: `job-hunt-copilot.vercel.app` belongs to someone else.
- **Trigger.dev deploys are manual** for now (`pnpm --filter @jhc/web trigger:deploy`). Deploying from CI needs a Trigger.dev access token as a GitHub secret; that can wait until jobs change often (M4).
- Deleting a lead that an application or outreach row points to is blocked by the database. That's fine until M2 adds deleting.

## Cost so far

$0. No AI calls. All services on free tiers.

## Notes for the next milestone

- Local dev: `pnpm db:start`, then `pnpm --filter @jhc/web dev`. Background jobs locally need `pnpm --filter @jhc/web trigger:dev` in a second terminal. That worker reads `.env.local`, so it writes to the **hosted** database; to point it at the local one, use `trigger dev start --env-file <file with local SUPABASE_URL / SUPABASE_SECRET_KEY>`.
- New tables: add them to the right list in `packages/db/src/schema.ts` and give them RLS in a migration, or the tests fail.
- `getCurrentUser()` in `apps/web/src/lib/auth.ts` is the single place that checks sign-in plus the allow-list.
- Decide UI direction (O1) before M2, then consider adding shadcn/ui and turning Cache Components back on.
- **Do in M2 (Nathan, 2026-12-11): fix the click lag between pages.** Each click waits ~0.3–0.6 s on the server with no visual feedback. Plan: add `loading.tsx` to the `(app)` group (instant skeleton + lets nav links prefetch), use `getClaims()` (local JWT check) instead of `getUser()` in `getCurrentUser`, and fold `is_allowed` + `is_admin` into one RPC.
