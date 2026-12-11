# Milestone 2: Import + Leads & Applications views (plan)

**Status:** Approved ("go", 2026-12-11) and built. Results in [[M2-report]].
**Spec refs:** §7 items 3, 4, 8; §8 (import mapping); §9 (profile seed). UI: [[DECISIONS]] D14.

## Review card

- **At the end you can:** upload your three Sheet tabs as CSVs, check a preview, import them, then triage leads and browse applications in the new dark serif + monospace look, with the keyboard.
- **Faster clicks:** pages show a skeleton instantly instead of freezing for half a second.
- 🟥 **Decide:** say "go" (or tell me what to change).
- 🟥 **Your QA at the end:** about 25 min, checklist below. You'll need CSV exports of the Jobs, Job leads and Outreach tabs.
- 🟨 **Risk:** your Sheet may have odd rows I haven't seen. The preview lists every row it can't read, so nothing is dropped silently.
- 🟨 **Database:** small changes (below); diagrams in [[DATABASE]] get updated.

---

## What gets built

| # | Piece | Plain English |
|---|---|---|
| 1 | New look | shadcn/ui components themed to D14: dark page, serif titles, monospace body, outlined buttons, boxed rows. Applied to every page, sign-in included. |
| 2 | Click-lag fix | Instant loading skeleton on every app page; a faster sign-in check (reads the login token locally instead of asking Supabase each click); one database call for "allowed + admin" instead of two. |
| 3 | Import page | Upload a CSV per tab → preview (counts: new / already imported / can't read, with the reason for each bad row) → Import. Follows spec §8: trims "Referred ", splits `||` notes, parses M/D/YYYY dates, keeps the raw notes text. Importing the same file twice adds nothing. |
| 4 | Leads view | Dense table; filter by status, track, location, source, priority; sort any column. Side panel with notes and link. Quick actions Skip / Hold / Mark applied, by button or key (j/k, s, h, a). |
| 5 | Applications view | Table grouped or filtered by status; side panel with timeline and notes (notes editable). |
| 6 | Your profile | A local command fills your profile from `docs/private/owner-profile.md`. Nothing personal enters the repo. |
| 7 | Cache Components (D11) | Try switching it back on; keep it only if it makes pages faster without fuss. Recorded either way. |

**Database changes (planned):** applications, contacts and outreach get a per-user "import key" so re-imports can't duplicate rows (leads already have one); leads get an `import` source and a place for the raw notes text. "Hold" uses the existing `pending` lead status.

## How we'll know it works

**Automated (CI must be green):**

- Importer unit tests with tricky rows: bad dates, trailing spaces, empty `↳`-style rows, `||` notes, unknown statuses.
- Import twice = no duplicates (against the local database).
- RLS tests extended to cover the new columns and the import path; user A can't import into user B's data.
- Browser test: import a sample CSV, see the rows, press **s** on a lead and see it marked Skipped.
- Sample CSVs in tests are made up. Your real exports never enter the repo.

**Your hands-on QA (on the live URL, after deploy):**

1. [ ] Click between Leads, Applications, Runs and Settings: each click responds at once (a skeleton or the page), with no freeze.
2. [ ] The app looks like D14: dark, serif page titles, monospace text, outlined buttons.
3. [ ] Export the Jobs, Job leads and Outreach tabs as CSV and upload each on the Import page. The preview counts match the row counts in your Sheet (minus any rows listed as unreadable, with reasons that make sense).
4. [ ] Import all three. Upload one again: the preview says 0 new.
5. [ ] Spot-check 10 applications: right company, position, date, status and notes.
6. [ ] Spot-check 10 leads: right priority, status, link and notes.
7. [ ] On Leads, filter to priority 1 + Not applied, then sort by company.
8. [ ] Use j/k to move and s / h / a on three leads; refresh: the changes stuck.
9. [ ] Open an application's side panel, edit its notes, refresh: the edit stuck.
10. [ ] Settings shows your profile filled in.

## Out of scope

Editing the profile (M3), scores and AI (M4), Gmail (M6), the Outreach page beyond storing imported rows (M8), deleting leads.
