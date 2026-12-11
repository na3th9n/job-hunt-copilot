# Start here

What needs you right now. Nothing else. Updated at the end of every session.
Labels: 🟥 needs you · 🟨 worth a glance · ⬜ reference

Last updated: 2026-12-09

## 🟥 Needs you

1. **Trigger.dev production key** (2 min): Trigger.dev dashboard → your project → API keys → **Production** → create a secret key. Paste it into `.env.local` as `TRIGGER_SECRET_KEY_PROD=...`, then tell Claude "key added".
2. **Then** do the QA checklist in [[M1-report]] on https://job-hunt-copilot-theta.vercel.app (about 15 min).

## 🟨 Worth a glance

- Optional tidy-up: switch off email/password sign-up in Supabase → Authentication → Providers → Email (only Google is used).
- Before Milestone 2: pick a UI direction (look at https://linear.app).

## Recent changes

- 2026-12-11: live URL added to Supabase's redirect URLs and Google's origins; Google sign-in on the live site checked (shows you as Admin).
- 2026-12-10: Milestone 1 pushed (public repo, CI green) and deployed to https://job-hunt-copilot-theta.vercel.app.
- 2026-12-09: Milestone 1 built. What changed:
  - New: [[OVERVIEW]] (one-page map with a diagram) and [[STATUS]].
  - [[DECISIONS]]: added D11 (Next.js setting), D12 (database conventions), D13 (free-tier limits re-checked).
  - [[M1-report]]: review card, test results and your QA checklist.
- 2026-12-09: ✅ Milestone 1 setup is done: OrbStack, Supabase, Google sign-in, Trigger.dev and Vercel are set up, and all keys in `.env.local` are tested.
- 2026-12-09: the repo will be **public (MIT)**. Personal details moved to `docs/private/` (not committed).
