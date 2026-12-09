# Status

Last updated: 2026-12-09

**Current milestone:** 1, Foundation. Built and tested locally. Waiting on the GitHub push, deploys and Nathan's QA.

## What works

- Sign in with Google (allow-list; Nathan is admin). Not-invited accounts see "You're not invited yet".
- App shell with Leads, Applications, Outreach, Runs and Settings pages (empty for now).
- Runs page: "Test run" starts a background job, and progress shows live.
- Database: every table from spec §5, with Row Level Security, migrated to the hosted Supabase project.

## Tests

| Suite | Count | State |
|---|---|---|
| Unit (schema lists, job logic) | 20 | ✅ local |
| RLS isolation + job tests (local Supabase) | 116 | ✅ local |
| Playwright smoke test | 5 | ✅ local |
| Secret scan test | 6 checks | ✅ local |
| CI on GitHub | — | not run yet (repo not pushed) |

## Next

Milestone 2: Import + Leads & Applications views. Needs the UI direction (O1) decided first.
