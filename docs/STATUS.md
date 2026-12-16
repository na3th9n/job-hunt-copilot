# Status

Last updated: 2026-12-15

**Current milestone:** 3 (Profile, search settings, Connect your AI) is built and tested; Claude ran its QA (D18). M2 and M3 wait for Nathan's end-of-run sign-off. Milestone 1 ✅ signed off 2026-12-11.

## What works

- Sign in with Google (allow-list; Nathan is admin). Not-invited accounts see "You're not invited yet".
- Look (D14): Milestone 1's plain style (system font, light or dark following your computer).
- **Import:** upload the Sheet's Jobs, Job leads and Outreach CSVs, preview counts and unreadable rows, import. Importing again adds nothing.
- **Leads:** filter, sort, search, side panel, keyboard triage (j/k, s/h/a/n, o).
- **Applications:** filter by status, side panel with timeline and editable notes.
- **Settings → Profile:** edit your profile (tracks, locations, proof points, exclusions…).
- **Settings → Searches:** several searches with simple + Advanced settings, Copy, on/off, and version history with Restore.
- **Settings → Connect your AI:** create (shown once) and revoke import keys.
- Runs page: "Test run" starts a background job, and progress shows live.
- Faster page changes: instant page outline, one database check per page instead of three.

## Tests

| Suite | Count | State |
|---|---|---|
| Unit (settings rules, importer, schema lists) | 60 | ✅ local |
| Database: RLS isolation, import keys, search versions, import (local Supabase) | 127 | ✅ local |
| Playwright browser tests | 14 | ✅ local |
| Secret scan test | 6 checks | ✅ local + CI |
| CI on GitHub | 3 jobs | ✅ green |

## Next

Milestone 4: the connector, the Job search prompt and scoring (next session). Nathan signs off M2–M3 at the end of the run (D18).

**Plan changed 2026-12-13 (D16):** the app no longer calls the Claude API. Each user's own AI runs the app's prompts and sends results back. The Chrome extension is on hold (D17). See [[AI-APPROACH]].
