# Start here

What needs you right now. Nothing else. Updated at the end of every session.
Labels: 🟥 needs you · 🟨 worth a glance · ⬜ reference

Last updated: 2026-12-24

## 🟥 Needs you

- 🟥 Next: invite **one** friend from the new Admin page (click "Admin" under your name), watch them set up with their own AI, and check neither of you sees the other's data. That's the roadmap's friend trial.
- 🟨 Next: set up the Daily run as a scheduled task in Claude Desktop (Settings → Connect your AI); your first summary email comes after its first run.

## 🟨 Worth a glance

- The public demo is live: https://job-hunt-copilot-theta.vercel.app/demo

- Neither your real Google sign-in nor your real Sheet import has been tried yet. If something looks off when you first use the app, tell Claude.

- Optional tidy-up: switch off email/password sign-up in Supabase → Authentication → Providers → Email (only Google is used).

## Recent changes

- 2026-12-24: ✅ Fix: pages you go back to now show current data, and Settings forms no longer overwrite newer values. Also quiets a dev-only warning on the demo.
- 2026-12-24: ✅ Milestone 11 live (CI green): a public demo at `/demo` with made-up data, plus a "Try the demo" link on sign-in. The Office Tower game (Milestone 10) is parked on the branch `game/office-tower` (pushed, not merged, not deployed).
- 2026-12-22: ✅ Milestones 8 and 9 deployed together (CI green, live). M9: Admin page (allow-list, users), Welcome setup for new friends (incl. ChatGPT/Gemini steps), Company pages + watch-list + "Network at this company", Settings → Your data (export / delete), security review (one gap fixed: watched companies are now private). Details in [[M9-report]].
- 2026-12-22: ✅ Milestone 8 built, tested and pushed (CI green, not deployed yet): **Draft outreach** / **Copy prompt** on each lead; your AI finds people on public pages (each with its source link) and drafts a LinkedIn note (≤ 300), an after-accept message and a cold email. It never sends. New Outreach page with confirm, Copy draft, I sent it and follow-up dates, plus networking by company. Details in [[M8-report]].
- 2026-12-22: ✅ Milestone 7 built and tested (not pushed yet): one Daily run prompt to schedule in Claude Desktop; new Today page (notifications, run health, Run now, email on/off), and the app opens on it; a summary email right after your AI's daily run (only when something changed, never on a day without a run); Runs shows how each run arrived; Shadow mode compares your old Sheet with the app. Details in [[M7-report]]. Pushed and deployed 2026-12-22, CI green; Resend set up; the 7am job is active.
- 2026-12-22: ✅ Milestone 6 built and tested (not pushed yet): your AI's Application tracking prompt updates your applications from your job emails (ids + one-line summaries only); new Inbox page for emails waiting on your reply, plus company aliases; "Applied" with no word for 30+ days becomes "Rejected" automatically. Eval 17/17. Details in [[M6-report]]. Pushed 2026-12-22, CI green.
- 2026-12-22: ✅ Milestone 5 built and tested (not pushed yet): paste a job link on Leads for your AI to fill in; the app checks SimplifyJobs and your job boards itself each morning; old leads expire and leads you applied to become Applied automatically. Details in [[M5-report]]. Pushed 2026-12-22, CI green.
- 2026-12-21: ✅ Milestone 4 built, tested and deployed: your AI can save leads (scored by the app) through the connector, import link or a results file; Leads shows score, why and breakdown; new Filtered out page; Connect your AI has setup steps and copy-ready prompts. Details in [[M4-report]]. 🟨 Next: connect Claude Desktop with your key and run the Job search prompt.
- 2026-12-21: you no longer do hands-on QA (D21). M2 and M3 signed off on CI + Claude's QA. `CLAUDE.md` rules updated to match.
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
