# Milestone 1: Foundation (plan)

**Status:** Planned, not started. Waiting for Nathan to read the spec and this plan, then say "go".
**Session:** One Claude Code session, opened in `~/dev/projects/job-hunt-app`.
**Spec refs:** §5 (data model), §6.1 (stack), §6.4 (jobs), §6.6 (security), §11 step 1, §12.

## Goal in one sentence

At the end you can open the app's live URL, sign in with Google (only if your email is on the allow-list), see an empty app shell, press a **"Test run"** button, and watch a background job start, run and finish on the screen. Every table from the spec exists, and tests prove one user can never see another user's data.

There are no job leads, emails or AI calls yet. This milestone builds the plumbing everything else sits on, and checks that each piece works end to end before we build on top of it.

## Before we start: setup ✅ done (2026-12-09)

All accounts exist, and every value in `.env.local` (project root, git-ignored) was tested from this Mac.

| Item | State | Notes for the M1 session |
|---|---|---|
| Docker | ✅ OrbStack installed, test container ran | Needed for the local Supabase copy. |
| Supabase CLI | ✅ runs through npm (`npx supabase`, v3.5) | Homebrew can't install it (outdated Xcode Command Line Tools). Add it as a dev dependency. |
| Supabase | ✅ project in East US; URL, publishable key, secret key and DB connection (session pooler) all tested | Keys use the new `sb_publishable_…` / `sb_secret_…` format. |
| Google sign-in | ✅ OAuth client (Testing mode, Nathan as test user); Google provider on in Supabase; redirect to Google checked | JavaScript origin is only `http://localhost:3000`. Add the Vercel URL once it exists. A real sign-in is first tested in M1. |
| Trigger.dev | ✅ Free tier; project ref and a **Development-only** scoped API key tested | Root keys are being phased out. Make separate scoped keys for production and CI deploys. |
| Vercel | ✅ Hobby account, signed up with GitHub | No project imported yet. |
| GitHub | ✅ `gh` signed in | M1 creates the **public** repo (D9) and shows Nathan the file list before the first push. |

## What gets built

| # | Piece | What it means in plain English |
|---|---|---|
| 1 | Monorepo | One repo with folders for the web app, the (future) Chrome extension, and shared code (pipeline, database, types). It uses pnpm + Turborepo. |
| 2 | Database schema | All tables from spec §5, created with Drizzle migrations so every change is versioned. Tracks and statuses are stored as data, not hard-coded (decision D6). |
| 3 | Row Level Security | Database rules so each row is visible only to its owner. The shared `companies` table is readable by all users and writable only by the server. |
| 4 | Sign-in | Google sign-in through Supabase. An **allow-list** table controls who can get in; anyone else sees "You're not invited yet". You're marked admin. |
| 5 | App shell | Next.js app with empty pages for Leads, Applications, Outreach, Runs and Settings, plus sign-out. It's plain on purpose: the look is decided before Milestone 2 (open item O1). |
| 6 | Job runner | Trigger.dev wired in, with a "Test run" job that writes a `runs` row, waits a few seconds over several steps, and finishes. The Runs page updates live (Supabase Realtime). |
| 7 | Deploy | The web app on Vercel and jobs on Trigger.dev, with secrets in their dashboards and not in the repo. |
| 8 | CI + secret scanning | GitHub Actions on every push: typecheck, lint, unit tests, database/RLS tests and an end-to-end smoke test. Since the repo is public, a secret scanner (gitleaks) runs before every commit and in CI, and blocks anything that looks like a key or password. |
| 9 | Project docs | `CLAUDE.md` (already drafted), `docs/OVERVIEW.md` (one-page map with a diagram), `docs/STATUS.md`, and `docs/DECISIONS.md` kept up to date. |
| 10 | Free-tier check | Re-check current Supabase / Trigger.dev / Vercel free-tier limits and record what we found in DECISIONS.md. |

## How we'll know it works

### Automated tests (I run these and report the results)

- **RLS isolation tests** (the most important ones): create users A and B in a local database, give each data in **every** user-owned table, and prove that A can't read, update or delete B's rows (and the reverse). A test also fails if a user-owned table has RLS switched off, so a future table can't skip it by accident.
- **Allow-list test:** a signed-in email that isn't on the list gets no access to any data.
- **Schema test:** migrations apply cleanly to an empty database and can be re-run.
- **Job test:** the test-run job, run in test mode, creates a `runs` row and ends as `succeeded`. A forced failure ends as `failed`, with the error saved.
- **End-to-end smoke test** (Playwright): the app loads, signed-out users get sent to sign-in, and a test user can sign in and see the shell.
- **Secret scan test:** a fake key put into a test commit gets blocked.
- CI must be green before I hand the milestone over.

### Your hands-on QA (required: the milestone isn't done until you've done this)

You'll do these on the **live URL**, not on my machine:

1. [ ] Open the live URL in a private window: you're sent to the sign-in page.
2. [ ] Sign in with your Google account: you land on the app shell and see your name.
3. [ ] Sign in with a Google account that is **not** on the allow-list (a second account, or a friend): it's refused.
4. [ ] Click every page in the nav (Leads, Applications, Outreach, Runs, Settings): each one loads, with no error screens.
5. [ ] Go to Runs and press **Test run**: a new run appears, moves through its steps live without a page refresh, and ends as succeeded.
6. [ ] Refresh the page: the finished run is still listed.
7. [ ] Sign out, then sign back in: everything still works.
8. [ ] Open the GitHub repo in a browser while signed out: you see the code and docs, and **no** `.env` files, `docs/private/` or personal details.
9. [ ] Open `docs/OVERVIEW.md` in Obsidian: it explains the system in a way you understand. If anything is unclear, tell me.

Record the result in `docs/milestones/M1-report.md` (each box ticked, or a note on what failed).

## What you get at the end

- `docs/milestones/M1-report.md`: what was built, how it was tested (with results), decisions made, known issues, and the QA checklist with your sign-off.
- Updated `docs/STATUS.md` and `docs/OVERVIEW.md`.
- A summary in chat of 10 lines or fewer: what changed, how to try it, risks.

## Out of scope for M1

Importing your Sheet, any AI calls, Gmail, job sources, scoring, notifications, the extension, and UI styling.

## Risks to watch

- **Supabase free tier pauses inactive projects:** fine for now; we'll revisit before the daily schedule starts (Milestone 7).
- **Google OAuth consent screen:** "Testing" mode is fine for sign-in. The harder Gmail restricted-scope rules come in Milestone 6.
