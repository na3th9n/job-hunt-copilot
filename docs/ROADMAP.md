# Job Hunt Copilot: Roadmap

The plan for every milestone after Milestone 1 (Milestone 1 has its own detailed plan in `milestones/M1-plan.md`).
Each milestone gets **one Claude Code session**, and each ends with something you can click.
These are outlines: each one gets a detailed plan (`milestones/Mx-plan.md`) at the start of its session, which you approve before work begins.

Last updated: 2026-12-09

---

## How every milestone works

1. **Start gate:** the session first checks that the previous milestone's report has your QA sign-off. If it doesn't, it stops and asks you to finish QA first.
2. **Plan:** a short plain-English plan + acceptance checks, saved as `milestones/Mx-plan.md`. You say "go".
3. **Build:** I work without asking permission for routine commands, and I run my own checks as I go.
4. **Tests:** every milestone adds automated tests for what it built. CI must be green before handover. Anything involving AI judgment is also checked against the **evaluation set** (real examples from your history with known right answers), and the pass rate is reported.
5. **Your QA (required):** you test the real running app with a checklist. The milestone isn't done until you sign it off in the report.
6. **Report:** `milestones/Mx-report.md` starts with a **review card** of 10 lines or fewer, which is the only part you need to read. Below it, for reference: what was built, how it was tested (with results), decisions, known issues, cost so far, and your QA sign-off. `STATUS.md`, `OVERVIEW.md` and `DECISIONS.md` get updated too.
7. **Your inbox:** `00-START-HERE.md` always lists only what needs you next (🟥 needs you · 🟨 worth a glance · ⬜ reference).

---

## Overview

| # | Milestone | You can… at the end | Needs decided first |
|---|---|---|---|
| 1 | Foundation | sign in and watch a test background job run live | — |
| 2 | Import + Leads & Applications views | see your whole Sheet history in the app | **UI direction (O1)** |
| 3 | Profile, API key, search configs | set up your profile, add your Anthropic key, create a search | — |
| 4 | Lead pipeline v1 (Simplify + ATS + scoring) | press "Run now" and get scored new leads | default score weights |
| 5 | More sources (YC, csjobs, web search) + upkeep | get leads from all server-side sources | — |
| 6 | Gmail tracking (Part A) | have applications update themselves from your inbox | — |
| 7 | Daily schedule + digest + **shadow mode** | get a morning email; compare with the current automation for 1–2 weeks | — |
| 8 | Outreach workspace | get contacts found and messages drafted, with Gmail drafts | **contact sourcing (O2)** |
| 9 | Chrome extension (Mode 1) | scan Work at a Startup, paste LinkedIn notes, save pages to the app | extension details (D8) |
| 10 | Friends-ready + networking + company pages | invite a first friend safely | — |
| 11 | Extension agent mode (Mode 2) | let Claude browse allow-listed sites for one-off research | — |

**Switch-over point:** after Milestone 7's shadow-mode comparison shows the app matches or beats the current scheduled task, you turn the old one off.
**Friends point:** after Milestone 10's security review and one-friend trial.

---

## Milestone 2: Import + Leads & Applications views

- **Build:** CSV import for the Jobs, Job leads and Outreach tabs (spec §8: trims "Referred ", splits `||` notes, parses dates, keeps the raw notes text); an import preview showing counts and any rows it couldn't read; a **Leads** view (filter/sort by status, track, location, source, priority; quick actions Skip / Hold / Mark applied); an **Applications** view (by status, per-application timeline and notes); seeding your profile from `docs/private/owner-profile.md` (a local, git-ignored file, never committed).
- **Tests:** importer unit tests with tricky rows (bad dates, trailing spaces, `↳`-style blanks); "import twice = no duplicates"; e2e test: import a sample CSV, then see the rows.
- **Your QA:** export your three tabs, import them, and check that the counts match the Sheet. Spot-check 10 applications and 10 leads for the right status/notes. Try each quick action.

## Milestone 3: Profile, API key, search configs

- **Build:** profile editor (strengths, proof points, ranked locations, exclusions); **API key settings** (add, "Test key", shown as `sk-…last4`, delete; stored encrypted; model per role: cheap = Haiku, smart = Sonnet); **search configs** (simple form + Advanced, version history with rollback, "copy config"); a daily $ budget setting.
- **Tests:** the key is never returned to the browser (API test); encryption round-trip; a user without a key can't start a run; restoring a config version brings back the old settings.
- **Your QA:** add your key and test it, delete it and re-add it, create two search configs, change a setting, then roll it back.

## Milestone 4: Lead pipeline v1 (SimplifyJobs + ATS APIs + scoring)

- **Build:** the pipeline fetch → normalize → dedupe → cheap AI triage → enrich → score → save, run as durable steps in Trigger.dev. Sources are the SimplifyJobs README parser and the Greenhouse / Ashby / Lever public APIs for a watch-list. Also: the weighted score with breakdown and 1/2/3 bands (D4), lead notes in the WHAT / SIZE / OUTREACH format, the **"Run now"** and **dry run** buttons, the **filtered-out log**, live progress, and token/cost tracking per run.
- **Evaluation set v1:** postings with known answers (defense → skip, "3+ years" → skip, new-grad full-stack NYC → keep with band 1, etc.) plus your existing leads' bands. It runs in CI.
- **Tests:** Simplify parser against a saved copy of the README (closed rows, 🇺🇸 rows, `↳` rows); ATS adapters against recorded responses; dedupe; scoring math; the eval pass rate.
- **Your QA:** do a dry run and check it against Simplify by eye; do a real run; open 10 new leads and judge whether the notes and scores make sense; check the filtered-out log for wrong skips; check the run cost.
- **Decide first:** default weights and band cut-offs (I'll propose numbers from your current priorities).

## Milestone 5: More sources + lead upkeep

- **Build:** YC public company job pages (with the "find the same role on the company's own careers page" step and the visa note); csjobs.ca; web search through a swappable search adapter (Claude's web search, or a standalone search API); a "confirm the posting is live" check; upkeep rules (30-day expiry; leads → Applied when they match an application; never touch Skipped/Pending).
- **Tests:** source adapters against recorded pages; upkeep rules on fixture data; eval set extended with YC/web examples.
- **Your QA:** run with each source toggled on alone, then check that leads from each look right and that links open live postings.

## Milestone 6: Gmail tracking (Part A)

- **Build:** Gmail connect (read-only + drafts scopes; you're added as a test user; a "reconnect Gmail" prompt for when Google expires the connection); the email search queries from spec §3.1; classification (confirmation / rejection / progress / needs reply); matching to applications including aliases (Twitch → Amazon); creating applications from confirmations; the 30-day auto-reject rule with the outreach exception; an events timeline per application. Only message ids + short summaries are stored, never email bodies.
- **Evaluation set v2:** your real emails, labelled (including rejections titled "Thank you for applying"). The emails themselves stay **out of the repo**, in a local, git-ignored folder.
- **Tests:** classifier eval pass rate; matching rules; 30-day rule edge cases (exactly 30 days, active outreach thread).
- **Your QA:** connect Gmail, run Part A, compare the status changes with what you know happened this month, and check the "needs reply" list.

## Milestone 7: Daily schedule + digest + shadow mode

- **Build:** a per-config schedule; the full daily run (Parts A + B + C); a morning **email digest** sent only when something matters, plus an in-app notifications list (D5); run history with summaries and cost; a daily budget stop; then **shadow mode**: for 1–2 weeks the app runs alongside the current scheduled task, and a comparison report shows leads found by one and not the other, and status updates that disagree.
- **Tests:** "quiet day = no email"; budget cap stops a run cleanly; a failed step retries without duplicating leads.
- **Your QA:** receive real digests for several days; read the comparison report; decide when to switch over.
- **Also check:** the Supabase pause-on-inactivity and Google token-expiry risks under daily use.

## Milestone 8: Outreach workspace

- **Build:** contacts per company; **contact sourcing** (O2: public sources + search results with links, you confirm); drafts (a LinkedIn note of 300 characters or fewer, an "after accept" message, a cold email); **Gmail drafts with your resume attached, never sent**; outreach status tracking and follow-up reminders in the digest; your outreach strategy by company size; proof-point suggestions.
- **Tests:** draft length limits; no send API is ever called (a test fails if one is); the Gmail draft has the attachment.
- **Your QA:** pick 3 leads, review the contacts found and the drafts, create a Gmail draft and check it in Gmail, mark one as sent and see the follow-up date appear.
- **Decide first:** contact sourcing (O2).

## Milestone 9: Chrome extension, Mode 1

- **Build:** a WXT extension (side panel or popup, D8); sign-in to the app; allow-listed sites only; Work at a Startup scan feeding the same pipeline; LinkedIn assist (pastes the note, **stops before Send**, detects when you click Send); a "Save to Job Hunt" button; pacing and daily caps.
- **Tests:** extractor tests on saved page snapshots; a test that the extension never clicks Send/Connect; caps are enforced.
- **Your QA:** install the unpacked extension, run a WaaS scan, do one LinkedIn connection note end to end (you click Send), and save one posting.
- **Decide first:** extension details (D8).

## Milestone 10: Friends-ready + networking + company pages

- **Build:** **security review** (auth, RLS, key encryption, extension permissions, no secrets or personal data in the repo; **turn on branch protection for `main`**, requiring a pull request before merging, deferred until now on purpose, see D14); export/delete-my-data; admin page (users, allow-list, usage); onboarding a friend with zero tuning; networking mode (people to know at high-tier companies and promising startups, even with no open role); company pages; company watch-list management.
- **Tests:** RLS suite re-run on every table; a full data delete leaves nothing behind; onboarding e2e for a new user.
- **Your QA:** invite **one** friend, watch them onboard, check they can't see your data and you can't see theirs, then invite the rest.

## Milestone 11: Extension agent mode (Mode 2)

- **Build:** Claude gets browser tools inside the extension for one-off research on allow-listed sites, with step and token caps, a Stop button, and never clicking Send/Submit/Apply/Connect.
- **Tests:** guardrail tests (blocked actions and blocked sites); cap enforcement.
- **Your QA:** give it 3 research tasks and watch it work.

---

## Later / not planned yet

- More LLM providers (OpenAI, Gemini), offered once the eval set passes on each one's default models (D2).
- Non-SWE roles and other fields (D6).
- Web push notifications (D5).
