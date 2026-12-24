# Job Hunt Copilot: Roadmap

The plan for every milestone after Milestone 1 (Milestone 1 has its own detailed plan in `milestones/M1-plan.md`).
Each milestone gets **one Claude Code session**, and each ends with something you can click.
These are outlines: each one gets a detailed plan (`milestones/Mx-plan.md`) at the start of its session, which you approve before work begins.

Last updated: 2026-12-13 (rewritten for "bring your own AI", D16: see [[AI-APPROACH]])

---

## How every milestone works

1. **Start gate:** the session first checks that the previous milestone's report has your QA sign-off. If it doesn't, it stops and asks you to finish QA first.
2. **Plan:** a short plain-English plan + acceptance checks, saved as `milestones/Mx-plan.md`. You say "go".
3. **Build:** I work without asking permission for routine commands, and I run my own checks as I go.
4. **Tests:** every milestone adds automated tests for what it built. CI must be green before handover. Anything involving AI judgment is also checked against the **evaluation set** (real examples from your history with known right answers), and the pass rate is reported. Since the app makes no AI calls (D16), the eval set runs locally through Claude Code on your subscription, not in CI.
5. **Your QA (required):** you test the real running app with a checklist. The milestone isn't done until you sign it off in the report.
6. **Report:** `milestones/Mx-report.md` starts with a **review card** of 10 lines or fewer, which is the only part you need to read. Below it, for reference: what was built, how it was tested (with results), decisions, known issues, and your QA sign-off. `STATUS.md`, `OVERVIEW.md` and `DECISIONS.md` get updated too.
7. **Your inbox:** `00-START-HERE.md` always lists only what needs you next (🟥 needs you · 🟨 worth a glance · ⬜ reference).

---

## Overview

| # | Milestone | You can… at the end | Needs decided first |
|---|---|---|---|
| 1 | Foundation ✅ | sign in and watch a test background job run live | — |
| 2 | Import + Leads & Applications views ✅ built | see your whole Sheet history in the app | — |
| 3 | Profile, search settings, "Connect your AI" ✅ built | edit your profile and searches, and create an import key | — |
| 4 | Connector + Job search prompt + scoring | run the Job search prompt in Claude and watch scored leads appear | default score weights (D4); **O3** |
| 5 | More sources + lead upkeep | get leads from every source, paste in a job link, and have old leads tidy themselves | — |
| 6 | Application tracking prompt (Part A) | have your AI read your inbox and update your applications | — |
| 7 | Daily schedule + digest + **shadow mode** | get a morning email; compare with the current task for 1–2 weeks | — |
| 8 | Outreach workspace + queue | press "Draft outreach" and get contacts and drafts back | **contact sourcing (O2)** |
| 9 | Friends-ready + networking + company pages | invite a first friend safely, using their own AI | — |
| 10 | Office Tower game (parked on branch `game/office-tower`) | — | — |
| 11 | Public demo | try the app at `/demo` with made-up data, no sign-in | — |

**Switch-over point:** after Milestone 7's shadow-mode comparison shows the new prompts match or beat the current scheduled task, you turn the old one off.
**Friends point:** after Milestone 9's security review and one-friend trial.
**On hold:** the Chrome extension (D17), see the end of this page.

---

## Milestone 2: Import + Leads & Applications views

- **Build:** CSV import for the Jobs, Job leads and Outreach tabs (spec §8: trims "Referred ", splits `||` notes, parses dates, keeps the raw notes text); an import preview showing counts and any rows it couldn't read; a **Leads** view (filter/sort by status, track, location, source, priority; quick actions Skip / Hold / Mark applied); an **Applications** view (by status, per-application timeline and notes); seeding your profile from `docs/private/owner-profile.md` (a local, git-ignored file, never committed).
- **Tests:** importer unit tests with tricky rows (bad dates, trailing spaces, `↳`-style blanks); "import twice = no duplicates"; e2e test: import a sample CSV, then see the rows.
- **Your QA:** export your three tabs, import them, and check that the counts match the Sheet. Spot-check 10 applications and 10 leads for the right status/notes. Try each quick action.

## Milestone 3: Profile, search settings, "Connect your AI"

- **Build:** profile editor (strengths, proof points, ranked locations, exclusions); **search configs** (simple form + Advanced, version history with rollback, "copy config"; D7); a **Connect your AI** settings page: create an import key (shown once, stored hashed), see when it was last used, revoke it. Remove the database leftovers of the old plan if we agree to (gmail_tokens, extension_sites, run cost columns).
- **Tests:** an import key only works for its owner and stops working once revoked; the key is never stored or shown again in readable form; restoring a config version brings back the old settings; RLS tests for any new table.
- **Your QA:** edit your profile, create two search configs, change a setting and roll it back, create an import key, revoke it and create a new one.

## Milestone 4: Connector + Job search prompt + scoring

- **Build:** the **connector (MCP)** on the live app, signed in with your import key, with tools such as get profile, get search settings, get known leads, save leads, log filtered-out, start/finish a run; the **import link** and **file upload** for the same data; the **Job search prompt**, filled in from your profile and settings, with a Copy button and setup steps for Claude Desktop; checking, de-duplicating and the **filtered-out log**; the weighted score worked out in the app from the factors the AI reports, with breakdown and 1/2/3 bands (D4); runs listed on the Runs page with live progress. Per O3, possibly the app's own free fetch of SimplifyJobs and the Greenhouse / Ashby / Lever feeds.
- **Evaluation set v1:** postings with known answers (defense → skip, "3+ years" → skip, new-grad full-stack NYC → keep with band 1, etc.) plus your existing leads' bands, run locally through Claude Code.
- **Tests:** the connector refuses a missing, wrong or revoked key; bad data is rejected with a clear reason; one user's key can never write another user's rows; dedupe; scoring math; the prompt includes the hard rules; source parsers against saved copies (if O3 says the app fetches).
- **Your QA:** connect Claude Desktop, run the Job search prompt, watch the leads arrive, open 10 and judge the notes and scores; check the filtered-out log; try the file upload with a file the AI made.
- **Decide first:** default weights and band cut-offs (I'll propose numbers from your current priorities); O3.

## Milestone 5: More sources + lead upkeep

- **Build:** the Job search prompt extended to YC company pages (with the "find the same role on the company's own careers page" step and the visa note), csjobs.ca and web search; a "confirm the posting is live" step; a **Paste a job link** box that queues a link for your AI to fill in; upkeep rules in the app (30-day expiry; leads → Applied when they match an application; never touch Skipped/Pending).
- **Tests:** upkeep rules on fixture data; the queue hands each link out once; eval set extended with YC/web examples.
- **Your QA:** run the prompt with each source switched on alone and check the leads and links; paste a job link and see it filled in after the next run.

## Milestone 6: Application tracking prompt (Part A)

- **Build:** the **Application tracking prompt** for your AI: the email searches from spec §3.1, classifying each email (confirmation / rejection / progress / needs reply) and sending back only the message id and a short summary; connector tools to read your applications and record email events; matching to applications in the app, including aliases (Twitch → Amazon); creating applications from confirmations; the 30-day auto-reject rule with the outreach exception; a "needs reply" list.
- **Evaluation set v2:** your real emails, labelled (including rejections titled "Thank you for applying"). They stay **out of the repo**, in a local, git-ignored folder, and run locally through Claude Code.
- **Tests:** matching rules; 30-day rule edge cases (exactly 30 days, active outreach thread); the app refuses anything that looks like a full email body.
- **Your QA:** run the prompt, compare the status changes with what you know happened this month, and check the "needs reply" list.

## Milestone 7: Daily schedule + digest + shadow mode

- **Build:** one **Daily run prompt** that does Parts A + B in order, plus step-by-step setup of a Claude Desktop scheduled task (and general steps for other AIs); a morning **email digest** sent by the app only when something matters, plus an in-app notifications list (D5); run history with summaries; a warning when no run has arrived for a day; then **shadow mode**: for 1–2 weeks the new prompt runs alongside the current scheduled task, and a comparison report shows leads found by one and not the other, and status updates that disagree.
- **Tests:** "quiet day = no email"; sending the same results twice doesn't duplicate leads; the "no run today" warning.
- **Your QA:** receive real digests for several days; read the comparison report; decide when to switch over.
- **Also check:** the Supabase pause-on-inactivity risk (daily imports should keep it awake).

## Milestone 8: Outreach workspace + queue

- **Build:** a **Draft outreach** button that adds a lead to the outreach queue; the **Outreach prompt** (find contacts from public sources with links, facts only, never guessed names; drafts: a LinkedIn note of 300 characters or fewer, an "after accept" message, a cold email); connector tools to read the queue and save contacts and drafts; contacts per company; **Copy draft** and **Open LinkedIn profile** buttons; outreach status tracking and follow-up reminders in the digest; your outreach strategy by company size; proof-point suggestions; a **Copy prompt** button on each lead for any AI.
- **Tests:** draft length limits; the connector has no send tool (a test fails if one appears); a contact without a source link is rejected.
- **Your QA:** queue 3 leads, run the prompt, review the contacts and drafts, copy one note into LinkedIn yourself, mark it sent and see the follow-up date appear.
- **Decide first:** contact sourcing (O2).

## Milestone 9: Friends-ready + networking + company pages

- **Build:** **security review** (auth, RLS, import keys, the connector, no secrets or personal data in the repo); export/delete-my-data; admin page (users, allow-list); onboarding a friend with zero tuning, including "connect your AI" steps for Claude and at least one other AI; networking mode (people to know at high-tier companies and promising startups, even with no open role); company pages; company watch-list management.
- **Tests:** RLS suite re-run on every table; a full data delete leaves nothing behind; onboarding e2e for a new user.
- **Your QA:** invite **one** friend, watch them onboard with their own AI, check they can't see your data and you can't see theirs, then invite the rest.

---

## On hold: Chrome extension (D17)

Was Milestones 9 and 11 (scan Work at a Startup, paste LinkedIn notes, "Save to Job Hunt", and an agent mode). With "bring your own AI", your AI does the browsing, and Copy draft / Paste a job link cover the rest. We'll come back to it if the manual steps get annoying.

## Later / not planned yet

- Testing and tuning the prompts on other AIs (ChatGPT, Gemini) beyond the first one in Milestone 9.
- Non-SWE roles and other fields (D6).
- Web push notifications (D5).
