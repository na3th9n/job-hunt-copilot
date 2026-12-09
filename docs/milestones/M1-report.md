# Milestone 1: Foundation (report)

**Dates:** 2026-12-09 → (in progress)
**Status:** Built and tested locally. Waiting for the GitHub push, deploys, then Nathan's QA.

## Review card (Nathan: read only this part)

- **You can now:** sign in with Google (allow-list, you're admin), click through an empty app shell, and press **Test run** on Runs to watch a background job tick through its steps live.
- 🟥 **Approve:** creating the public GitHub repo + first push, then the deploys to Vercel and Trigger.dev (asked in chat).
- 🟥 **Test:** the QA checklist below on the live URL (about 15 min), once it's deployed.
- 🟥 **Decide:** nothing new.
- 🟨 **Risks:** Supabase pauses after a week of no activity; Google sign-in stays in "Testing" mode (fine for now).
- **Tests:** 147 passing locally (20 unit, 116 RLS + job, 5 browser, 6 secret-scan checks). CI not run yet: the repo isn't pushed. No AI yet, so no eval set.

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
| Job (`packages/core`) | Test run ends as `succeeded` with every step done; a forced failure ends as `failed` with the error saved. Run in memory and against the local Supabase. | ✅ 5/5 |
| Playwright smoke (`apps/web/e2e`) | Signed-out → sign-in page; allow-listed user sees their name and every nav page loads; Runs page connects to live updates; not-invited user is refused; sign-out works. | ✅ 5/5 |
| Secret scan (`scripts/test-secret-scan.sh`) | Fake AWS, Supabase, Trigger.dev and Postgres-URL secrets and a `.env.local` are all blocked; a clean commit goes through. | ✅ 6/6 |
| CI on GitHub | All of the above on every push. | ⏳ after the first push |

### My own checks

- Applied the migrations to the hosted Supabase project (it was empty) and allow-listed the admin email there.
- Built the production web app; typecheck and lint are clean.
- Scanned all files for the first commit: no secrets, no email addresses, no Supabase/Trigger.dev project IDs.

## Nathan's hands-on QA (required)

Do these on the **live URL**. Tick each one, or write what went wrong.

- [ ] 1. Open the live URL in a private window: you're sent to the sign-in page.
- [ ] 2. Sign in with your Google account: you land on the app shell and see your name.
- [ ] 3. Sign in with a Google account that is **not** on the allow-list: it's refused ("You're not invited yet").
- [ ] 4. Click every page in the nav (Leads, Applications, Outreach, Runs, Settings): each one loads, no error screens.
- [ ] 5. Go to Runs and press **Test run**: a new run appears, moves through its steps live without a refresh, and ends as succeeded.
- [ ] 6. Refresh the page: the finished run is still listed.
- [ ] 7. Sign out, then sign back in: everything still works.
- [ ] 8. Open the GitHub repo while signed out: code and docs are there, and **no** `.env` files, `docs/private/` or personal details.
- [ ] 9. Open `docs/OVERVIEW.md` in Obsidian: it makes sense to you (tell me anything unclear).

Note for step 3: Google OAuth is in Testing mode, so Google itself may block an account that isn't a test user before it reaches the app. Either result counts as "refused".

**Signed off by Nathan:** ☐ yes, date: ____

## Decisions made

- [D11](../DECISIONS.md): Next.js 16 with Cache Components off for now.
- [D12](../DECISIONS.md): database conventions (`user_id` everywhere, composite keys, allow-list needs a confirmed email).
- [D13](../DECISIONS.md): free-tier limits, re-checked.

## Known issues and risks

- **Supabase pauses** after a week without activity (free tier). Until the daily run starts (M7), un-pause it in the dashboard if needed.
- **Email/password sign-up** is on by default in the hosted Supabase project. It can't get past the allow-list (it needs a confirmed, listed email), but switching it off in Supabase → Authentication → Providers → Email is tidier. 🟨
- **Trigger.dev deploys are manual** for now (`pnpm --filter @jhc/web trigger:deploy`). Deploying from CI needs a Trigger.dev access token as a GitHub secret; that can wait until jobs change often (M4).
- Deleting a lead that an application or outreach row points to is blocked by the database. That's fine until M2 adds deleting.

## Cost so far

$0. No AI calls. All services on free tiers.

## Notes for the next milestone

- Local dev: `pnpm db:start`, then `pnpm --filter @jhc/web dev`. Background jobs locally need `pnpm --filter @jhc/web trigger:dev` in a second terminal.
- New tables: add them to the right list in `packages/db/src/schema.ts` and give them RLS in a migration, or the tests fail.
- `getCurrentUser()` in `apps/web/src/lib/auth.ts` is the single place that checks sign-in plus the allow-list.
- Decide UI direction (O1) before M2, then consider adding shadcn/ui and turning Cache Components back on.
