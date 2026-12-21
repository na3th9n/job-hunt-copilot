# Milestone 2: Import + Leads & Applications views (report)

**Dates:** 2026-12-11 → 2026-12-11
**Status:** Done. Deployed 2026-12-11, signed off 2026-12-21 (D21).

## Review card (Nathan: read only this part)

- **You can now:** upload your Sheet's three tabs on **Import** (preview first, nothing saved until you press Import), then triage **Leads** with the keyboard and browse **Applications** with a side panel. The look is M1's plain style, as you asked (D14).
- **Faster clicks:** every page shows its frame instantly, and the sign-in check went from 3 trips to the database to 1.
- ✅ **Deployed:** live database updated, your profile filled in, pushed to `main`; CI green (3/3 jobs), Vercel live.
- 🟥 **Decide:** nothing.
- 🟥 **Test:** the QA checklist below, after the deploy (about 25 min). You'll need CSV exports of Jobs, Job leads and Outreach.
- 🟨 **Risks:** your real Sheet may have status words I haven't seen. They show up as "can't read" rows with the reason; tell me and I'll add them.
- 🟨 **Database:** small additions only (diagram below).
- **Tests:** 189 passing (47 unit, 125 database, 11 browser, 6 secret-scan checks). No AI yet, so no eval set.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Look (D14) | shadcn/ui buttons and a TanStack table styled like M1: system font, soft grey borders, rounded buttons, light or dark following your computer. A dark serif + monospace version was built first and dropped at your request. |
| Click-lag fix | `loading.tsx` + a skeleton inside each page; `getClaims()` checks the login token locally (the project signs tokens with ES256 keys, so no network call); one `my_access()` database call replaces `is_allowed` + `is_admin`. |
| Cache Components (D11 → D15) | Switched on with Partial Prefetching. Each app page's frame is pre-built (◐ in the build output) and the signed-in data streams in. |
| Importer | `packages/core/src/import`: CSV parser for the Jobs, Job leads and Outreach tabs (spec §8), and a saver that runs as the signed-in user (RLS applies). Detects the tab from the headers. |
| Import page | Upload one or more CSVs → counts (rows read / new / already imported / repeated in file / can't read, with line numbers and reasons) → Import. |
| Leads | TanStack Table: filter by status, priority, track, location, source; search; sort any column; side panel with WHAT / SIZE / OUTREACH notes and the original text. Keys: j/k move, s skip, h hold, a applied, n back to not applied, o open link, / search. |
| Mark applied | Links the lead to an existing application with the same company + position (e.g. imported), or creates one dated today. |
| Applications | Table filtered by status ("Active" by default); side panel with timeline and editable notes (⌘↵ saves). |
| Outreach | Imported contacts and outreach are stored; the page shows their counts until the workspace arrives (M8). |
| Profile | `pnpm db:seed-profile` fills a profile from a JSON file; Settings shows it (read-only until M3). Your file is `docs/private/owner-profile.json` (git-ignored). The repo only has a made-up example. |
| Local dev against local DB | `pnpm --filter @jhc/web dev:local` runs the app on port 3001 against the local Supabase. |

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| Importer unit tests (`packages/core/test/unit/import-parse.test.ts`) | Dates (M/D/YYYY, M/D/YY, ISO, impossible dates), "Referred " with a trailing space, the status column titled with your name, `↳` = same company, blank and repeated rows, WHAT/SIZE/OUTREACH notes, free-text "Posted", `NOTE: … \|\| AFTER ACCEPT: …`, email vs LinkedIn, byte-order mark and non-breaking spaces. Every row is counted somewhere. | ✅ 23 |
| Import against the local database (`import.db.test.ts`) | Import all three tabs; importing again adds 0; your edits survive a re-import; each user has their own copy; A can't import into B's account; a non-invited user can't import. | ✅ 9 (incl. 3 job tests) |
| RLS suite (`packages/db`) | All M1 isolation tests, plus: `my_access()` answers only about the caller and is closed to signed-out visitors; re-import keys are unique per user, not across users. | ✅ 116 |
| Browser tests (Playwright, `e2e/m2.spec.ts` + smoke) | Import a sample CSV, see the preview, import, re-import finds 0 new; filter + j/k + s, survives refresh; Mark applied doesn't duplicate an imported application; edit notes, survives refresh; all M1 checks. | ✅ 11 |
| Secret scan | Unchanged. | ✅ 6 |

All test CSVs are made up (`packages/core/test/fixtures`). Your real exports never enter the repo.

### My own checks

- Ran the app against the local database with a demo account and the sample data: Leads, keyboard triage, Applications, notes, Import page and Settings all work.
- **Found and fixed:** "Mark applied" on a lead created a second application when an imported one already existed. It now links to the existing one, and a browser test covers it.
- **Found and fixed:** the shadcn setup tool pulled in an unrelated npm package called `cn`. Removed it, and wrote the usual 5-line helper instead.
- **Found and fixed:** with Cache Components on, the login-token check read the clock while the page was being pre-built. The sign-in check now marks itself as per-request.
- Measured one trip to the hosted database from here: about 0.1–0.5 s. The old sign-in check made 3 of those per click; it now makes 1.
- Production build: every app page shows as "partially pre-built" (◐).
- Deploy: applied migration 0003 to the hosted database (checked the new columns are there and `my_access()` is closed to signed-out visitors), seeded your profile and 5 tracks there, pushed to `main`. CI passed all 3 jobs; Vercel deployed; the live sign-in page loads and signed-out visitors are redirected to it. I can't sign in with your Google account, so the signed-in pages on the live site are first checked in your QA.
- **Not done:** rendering the changed Mermaid diagrams. Both ways I tried (the Mermaid command-line tool through your Chrome, and opening a local test page) were blocked by my safety settings. The diagrams use the same syntax as the M1 ones, which did render. 🟨 Please glance at the diagram below and in [[DATABASE]] in Obsidian and tell me if one doesn't draw.

## Nathan's hands-on QA (required)

Do these on the **live URL** after the deploy. Tick each one, or write what went wrong.

- [ ] 1. Click between Leads, Applications, Runs and Settings: each click responds at once (a grey outline or the page), with no freeze.
- [ ] 2. The app looks like Milestone 1 (plain system font), in light or dark to match your computer.
- [ ] 3. In Google Sheets, for each of Jobs, Job leads and Outreach: File → Download → CSV. On **Import**, choose all three. Each preview's "Rows read" matches that tab's row count (minus empty rows); any "can't read" rows have reasons that make sense.
- [ ] 4. Press Import on all three. Then choose one file again: it shows 0 new.
- [ ] 5. Spot-check 10 applications: right company, position, date, status and notes.
- [ ] 6. Spot-check 10 leads: right priority, status, link and notes.
- [ ] 7. On Leads, set Priority to 1 (status is already Not applied), then click the Company header to sort.
- [ ] 8. Use j/k to move and s / h / a on three leads; refresh: the changes stuck. (Press n to undo one.)
- [ ] 9. On Applications, click a row, edit its notes, press Save; refresh: the edit stuck.
- [ ] 10. Settings shows your profile.

Tip: the CSVs you download contain your data. Keep them out of the repo folder, or delete them after importing.

**Signed off:** ✅ 2026-12-21, on CI + Claude's QA run (D21: Nathan skips hands-on QA). Not yet tried with Nathan's real Google sign-in and real Sheet (🟨).

## Database changes

```mermaid
erDiagram
    LEADS {
        enum source "NEW value: import"
        text notes_raw "NEW: original notes text"
    }
    APPLICATIONS {
        text dedupe_key "NEW: company + position + date"
    }
    CONTACTS {
        text company_name "NEW: company as written"
        text dedupe_key "NEW: company + name"
    }
    OUTREACH {
        text role_title "NEW: role it's about"
        text dedupe_key "NEW: company + name + channel + role"
    }
```

- **`dedupe_key` on applications, contacts and outreach** (leads already had one), each unique per user. Why: importing the same file twice must not create duplicates. Optional, so rows created later without one (e.g. from Gmail) are fine.
- **`leads.notes_raw`**: keeps the Sheet's notes text exactly as written, next to the split-up WHAT / SIZE / OUTREACH version.
- **`contacts.company_name`** and **`outreach.role_title`**: the Sheet names the company and role as text; linking them to shared company records comes in M4.
- **New lead source `import`**, so imported leads are labelled "Sheet import".
- **New function `my_access()`** (not a table): answers "allowed?" and "admin?" in one call.
- Migration: `packages/db/migrations/0003_m2_import.sql`. Full picture in [[DATABASE]].

## Decisions made

- [D14](../DECISIONS.md): UI direction (was O1).
- [D15](../DECISIONS.md): Cache Components switched on.

## Known issues and risks

- **Status words not in my list** become "can't read" rows (nothing is guessed). Known words: Applied, Under review, Referred, OA, Assessment done, Take-home, Interview (scheduled), Offer, Rejected, Not pursuing, Incomplete, Expired, plus a few synonyms.
- **Re-importing never updates rows.** If you fix a typo in the Sheet for a row that was already imported, the app keeps the old version. That's deliberate (it protects edits made in the app). A changed company, role or date counts as a new row.
- **Outreach links** to a lead or application only when exactly one has the same company + role.
- **Desktop first:** on a narrow window the side panel moves under the table.
- The Next.js dev badge overlaps the sidebar's name in dev mode only.

## Cost so far

$0. No AI calls. All services on free tiers.

## Notes for the next milestone

- Every app page now follows one pattern: a sync `page.tsx` that renders `<Suspense fallback={<PageSkeleton/>}>` around an async `…Content` component. Anything that reads cookies or the database must be inside it, or the build fails under Cache Components.
- `getCurrentUser()` calls `connection()` first (per-request), then `getClaims()` + `my_access()`.
- Quick actions live in `apps/web/src/app/(app)/leads/actions.ts`; the importer in `packages/core/src/import`.
- `@tanstack/react-table` is pinned to v8 (v9 has a different API).
- Seeding a profile: `pnpm db:seed-profile [file.json] [email]` (defaults: `docs/private/owner-profile.json`, `ADMIN_EMAIL`). The account must have signed in once.
