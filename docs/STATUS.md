# Status

Last updated: 2026-12-09

**Current milestone:** 1, Foundation. Deployed to https://job-hunt-copilot-theta.vercel.app and checked end to end (CI green). Waiting for Nathan's QA.

## What works

- Sign in with Google (allow-list; Nathan is admin). Not-invited accounts see "You're not invited yet".
- App shell with Leads, Applications, Outreach, Runs and Settings pages (empty for now).
- Runs page: "Test run" starts a background job, and progress shows live.
- Database: every table from spec §5, with Row Level Security, migrated to the hosted Supabase project.

## Tests

| Suite | Count | State |
|---|---|---|
| Unit (schema lists, job logic) | 20 | ✅ local + CI |
| RLS isolation + job tests (local Supabase) | 117 | ✅ local + CI |
| Playwright smoke test | 6 | ✅ local + CI |
| Secret scan test | 6 checks | ✅ local + CI |
| CI on GitHub | 3 jobs | ✅ green |

## Next

Milestone 2: Import + Leads & Applications views. Needs the UI direction (O1) decided first.
