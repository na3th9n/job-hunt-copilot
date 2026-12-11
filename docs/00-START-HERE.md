# Start here

What needs you right now. Nothing else. Updated at the end of every session.
Labels: 🟥 needs you · 🟨 worth a glance · ⬜ reference

Last updated: 2026-12-09

## 🟥 Needs you

1. **Do the QA checklist** in [[M1-report]] on https://job-hunt-copilot-theta.vercel.app (about 15 min), then tick the sign-off. Everything is set up and I've checked sign-in and a live Test run myself.

## 🟨 Worth a glance

- Optional tidy-up: switch off email/password sign-up in Supabase → Authentication → Providers → Email (only Google is used).
- Before Milestone 2: pick a UI direction (look at https://linear.app).

## Recent changes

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
