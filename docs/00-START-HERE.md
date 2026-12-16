# Start here

What needs you right now. Nothing else. Updated at the end of every session.
Labels: 🟥 needs you · 🟨 worth a glance · ⬜ reference

Last updated: 2026-12-15

## 🟥 Needs you

1. **Nothing urgent.** Per D18 you sign off M2 and M3 (and later milestones) in one pass at the end. When you're ready: **M3 QA** in [[M3-report]] (about 10 min), and **M2 QA:** it's live. Do the checklist in [[M2-report]] on https://job-hunt-copilot-theta.vercel.app (about 25 min), then tick the sign-off. You'll need CSV exports of the Jobs, Job leads and Outreach tabs.

## 🟨 Worth a glance

- Optional tidy-up: switch off email/password sign-up in Supabase → Authentication → Providers → Email (only Google is used).

## Recent changes

- 2026-12-15: ✅ Milestone 3 built: Settings has Profile, Searches (with version history) and Connect your AI (import keys). What changed:
  - New: [[M3-plan]], [[M3-report]].
  - [[DECISIONS]]: D18 (one-go run, Claude runs QA, you sign off at the end), D19 (app fetches no-AI job sources, was O3), D20 (contacts from public sources, was O2). Nothing left in "Still open".
  - [[DATABASE]]: new `import_keys` table; old unused `gmail_tokens`, `extension_sites` and run cost columns removed.
  - `CLAUDE.md`: notes the D18 exception to the per-milestone QA gate.
- 2026-12-13: plan changed to "bring your own AI" (D16) and the Chrome extension put on hold (D17). Docs only, no code changes. Nathan approved [[AI-APPROACH]] on 2026-12-14.

- 2026-12-11: Milestone 2 deployed (CI green). Your profile is filled in on the live site.
- 2026-12-11: Look changed back to Milestone 1's plain style, at your request (D14 updated). Table, side panel and shortcuts stay.
- 2026-12-11: Milestone 2 built and tested locally. What changed:
  - New: [[M2-report]] (review card + your QA checklist).
  - [[DECISIONS]]: added D15 (Cache Components on).
  - [[DATABASE]]: new columns for re-import safety (diagram in the report).
  - [[STATUS]] and [[OVERVIEW]] updated (new "How a page loads quickly" section).
- 2026-12-11: UI direction decided (D14 in [[DECISIONS]]): Linear-style table, side panel and shortcuts, in a dark serif + monospace look. O1 removed from "Still open".
- 2026-12-11: [[M2-plan]] written.
- 2026-12-11: ✅ Milestone 1 signed off.
- 2026-12-11: new [[DATABASE]] page with diagrams of every table. From now on, each milestone report shows any database changes as a diagram.
- 2026-12-11: Trigger.dev production key added; fixed a bug where live updates didn't show in the browser; a live Test run now works end to end.
- 2026-12-11: live URL added to Supabase's redirect URLs and Google's origins; Google sign-in on the live site checked (shows you as Admin).
- 2026-12-10: Milestone 1 pushed (public repo, CI green) and deployed to https://job-hunt-copilot-theta.vercel.app.
- 2026-12-09: Milestone 1 built. What changed:
  - New: [[OVERVIEW]] (one-page map with a diagram) and [[STATUS]].
  - [[DECISIONS]]: added D11 (Next.js setting), D12 (database conventions), D13 (free-tier limits re-checked).
  - [[M1-report]]: review card, test results and your QA checklist.
- 2026-12-09: ✅ Milestone 1 setup is done: OrbStack, Supabase, Google sign-in, Trigger.dev and Vercel are set up, and all keys in `.env.local` are tested.
- 2026-12-09: the repo will be **public (MIT)**. Personal details moved to `docs/private/` (not committed).
