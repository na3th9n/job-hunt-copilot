# Status

Last updated: 2026-12-23

**Current milestone:** all 9 milestones are built and live (M8 and M9 deployed 2026-12-22). Next: the one-friend trial.

**M11 (public demo at `/demo`)** is built, not yet deployed. **M10 (Office Tower game)** is parked on the branch `game/office-tower`.

**M4–M9 in one line each:** connector + Job search prompt + scoring (M4); more sources, paste a job link, lead upkeep (M5); Application tracking prompt + Inbox (M6); Daily run, Today page, summary email (M7); Outreach workspace + queue (M8); Admin, Welcome, Companies, export/delete, security review (M9). Details in each report.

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

Milestone 4: the connector, the Job search prompt and scoring (next session). No hands-on QA from Nathan (D21).

**Plan changed 2026-12-13 (D16):** the app no longer calls the Claude API. Each user's own AI runs the app's prompts and sends results back. The Chrome extension is on hold (D17). See [[AI-APPROACH]].
