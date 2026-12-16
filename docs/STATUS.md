# Status

Last updated: 2026-12-13

**Current milestone:** 2 (Import + Leads & Applications views) is deployed, CI green. Waiting for Nathan's QA. Milestone 1 ✅ signed off 2026-12-11.

## What works

- Sign in with Google (allow-list; Nathan is admin). Not-invited accounts see "You're not invited yet".
- Look (D14): Milestone 1's plain style (system font, light or dark following your computer).
- **Import:** upload the Sheet's Jobs, Job leads and Outreach CSVs, preview counts and unreadable rows, import. Importing again adds nothing.
- **Leads:** filter, sort, search, side panel, keyboard triage (j/k, s/h/a/n, o).
- **Applications:** filter by status, side panel with timeline and editable notes.
- **Settings:** shows the profile (editing comes in M3).
- Runs page: "Test run" starts a background job, and progress shows live.
- Faster page changes: instant page outline, one database check per page instead of three.

## Tests

| Suite | Count | State |
|---|---|---|
| Unit (importer, schema lists, job logic) | 47 | ✅ local + CI |
| Database: RLS isolation, import, job tests (local Supabase) | 125 | ✅ local + CI |
| Playwright browser tests | 11 | ✅ local + CI |
| Secret scan test | 6 checks | ✅ local + CI |
| CI on GitHub | 3 jobs | ✅ green |

## Next

Nathan's M2 QA, then Milestone 3: profile editor, search settings, "Connect your AI" (import keys).

**Plan changed 2026-12-13 (D16):** the app no longer calls the Claude API. Each user's own AI runs the app's prompts and sends results back. The Chrome extension is on hold (D17). See [[AI-APPROACH]].
