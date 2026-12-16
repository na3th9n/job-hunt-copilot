# Job Hunt Copilot — Product & Build Spec

> **Update 2026-12-13: "bring your own AI" (D16).** The app no longer calls any AI API. Each user runs the prompts in their own AI tool, which sends results back through a connector (MCP), an import link or a file upload. The Chrome extension is on hold (D17). Sections changed by this are marked **[D16]**. The full reasoning is in `docs/AI-APPROACH.md`.

> Handoff doc for Claude Code. It describes what the owner's current Claude-run job search automation does, and what the web app that replaces it should do. **UI look and feel is intentionally left open**: the owner will work that out with you in conversation. Treat the "Open decisions" section as questions to settle with him before building those parts.

---

## 1. Why this exists

Today the whole pipeline runs as a daily Claude scheduled task that writes into a Google Sheet (tabs: Jobs, Job leads, Outreach). It works, but:

- Google Sheets is the wrong UI: rows are cramped, notes are walls of text, sorting/re-ordering has to be done with fragile row-move scripts, and there's no view built around how the owner actually works (triage leads → apply → reach out → follow up).
- It only works for the owner. Friends want to use the same automations with their own profile, preferences, and inbox.
- Priority scoring is crude (3 buckets driven mostly by recency) and can't be tuned per person.

**Goal:** a multi-user web app that stores everything in a cloud database and gives each user a UI suited to their own workflow. **[D16]** The search/tracking work itself runs in each user's own AI tool (Claude or any other) from prompts the app provides, and the results flow back into the app.

---

## 2. Users

- **Owner:** new-grad SWE job seeker; power user; admin of the app.
- **Friends:** each has their own account, profile, preferences, inbox connection and data. Users never see each other's data.
- Assume < 20 users. No public sign-up needed at first (invite-only / allow-list is fine).

---

## 3. What the current automation does (the behavior to reproduce)

### 3.1 Daily run: Part A, application tracking from Gmail

1. Search the user's Gmail for the last ~3 days (excluding sent mail) with several queries:
   - **Confirmations:** subject contains applying / application / applied / received / "interest in" / "thank you for applying".
   - **Rejections:** "unfortunately", "not to move forward", "other candidates", "not be moving forward", "regret to inform", "decided to pursue".
   - **Progress:** interview, assessment, CodeSignal, HackerRank, take-home, "next steps", offer, recruiter.
   - Ignore LinkedIn job alerts, LeetCode, newsletters, promotions, and bank/government "application" emails.
2. Read ambiguous emails in full before classifying. Many rejections are titled "Thank you for applying".
3. **Match** emails to existing applications by company + position (handle aliases, e.g. Amazon roles may come from Twitch).
   - Status change → update status and add a short dated note.
   - Confirmation for a role not yet tracked → create an application (date = email date, status Applied, note "Added from email"). If it matches a lead, mark the lead Applied.
   - Rejection that matches a lead → mark the lead Closed.
4. **30-day no-response rule:** any application whose status is exactly "Applied" and is > 30 days old, with no email from that company since applying (other than the auto-confirmation), becomes "Rejected" with the note "Assumed rejected: no response in 30+ days (auto, &lt;date&gt;)". Skip applications where the user has an active outreach thread with that company (contact status Replied / Call booked / Referred).
5. Flag emails from real people that need a reply (recruiters, referrers, hiring managers).

### 3.2 Daily run: Part B, finding new leads

1. **Upkeep:** "Not applied" leads posted > 30 days ago → Expired. Leads whose company+role now appear in Applications → Applied. Never touch leads the user marked Skipped or Pending (on hold).
2. **Sources** (look back ~3 days):
   - **SimplifyJobs New-Grad list:** `https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/README.md`. Parse the "Software Engineering" and "Data Science, AI & ML" HTML tables: company (a `↳` row means same as the row above), role, location, apply link, age ("2d" = recent; "1mo" = old). Skip rows with no apply link (closed) and rows flagged 🇺🇸 (US citizenship required). %% For now, US citizenship required is fine, leave that as a configurable option %%
   - **YC Work at a Startup** (new-grad-OK eng roles, newest first). WaaS needs a login, so prefer the public `ycombinator.com/companies/<slug>/jobs` pages, which include a `datePosted` field in the page source. For every YC role, look for the same role on the company's own careers page / ATS board and prefer that link and its details. Record the visa note (sponsors / "US citizen/visa only" / silent).
   - **csjobs.ca** Toronto "New Grad & Full-Time Roles".
   - **Web search** for new-grad / junior full-stack, frontend and product engineer roles in the user's target cities posted this week (Built In, Greenhouse, Ashby, Lever).
   - Recommended addition: poll **public ATS job-board APIs** for a watch-list of companies. This is deterministic and cheap compared with LLM search (see §6.3).
3. **Filters:** skip excluded industries (the owner: defense, meaning companies building for military/national security or whose main customers are defense/government security agencies; check the company site when unsure), roles already tracked (including Skipped/Closed/Pending), internships/co-ops, roles needing 2+ years, roles outside the user's locations. Confirm the posting is live before adding.
4. **Enrich each lead** with notes in this format (2–4 short sentences, facts only, never guess people's names):
   `WHAT: <what the company does, team/role>. SIZE: <headcount/stage, culture notes>. OUTREACH: <who to contact and how>. <fit / visa caveats; "YC link (no posting on their own site)" when applicable>.`
5. **Outreach approach by company size** (the owner's Outreach Strategy):
   - < ~50 people: founder/CTO directly; lead with a specific take on their product + one thing shipped; skip recruiters.
   - ~50–2,000: a school-alum engineer or an engineer on the team for a referral, then the recruiter who owns the role.
   - 2,000+ / banks: alum engineer for a referral, then the university/early-talent recruiter; apply fast.
   - Staffing/consulting: message the recruiter on the posting and ask who the client is.
   - Suggest the best proof point per lead from the user's profile (e.g. an AI dev-tool side project for dev-tools companies, an internship's dashboards for product/full-stack roles, a hardware capstone for robotics). For US roles, remind Canadians to mention they're TN-eligible. %% This should always be configurable by the user. Maybe we can have a dynamic config format and have the user able to use natural language to create their own filters? Thoughts on that %%

### 3.3 Daily run: Part C, notification

Send a short notification **only when something matters**: new applications, status changes (rejections, OAs, interviews), auto-rejections, emails needing a reply, and new high-priority leads (count + top 3 with company, role, location, link, one-line why). Silence on quiet days.

### 3.4 On-demand outreach (currently done in chat, should be in the app)

- User picks leads they want outreach for.
- App researches contacts (founders/CTO from YC company pages and team pages; alumni/engineers the user identifies), and drafts:
  - a LinkedIn connection note (≤ 300 chars), and
  - an "after they accept" follow-up message, and/or
  - a cold email (with resume attached) saved as a **Gmail draft**, never auto-sent.
- Track each contact: status (To send, Sent, Followed up, Replied, Call booked, Referred, No response, Declined, Connected but no reply), date sent, follow-up due date, notes.
- **New ask:** a "networking" mode that suggests people to connect with at high-tier companies and up-and-coming startups **even when there's no open role**, so relationships exist before roles open.

### 3.5 Hard rules (keep these in the product)

- Never apply to jobs, send emails, or send LinkedIn messages automatically. The app drafts; the user sends.
- Gmail access is read-only plus drafts.
- No server-side automation of LinkedIn or other logged-in sites, and never store users' passwords or session cookies on the server. **[D16]** Anything that needs a login happens on the user's side (their own AI or browser), with the user clicking the final Send. The app's connector has no send tool, and every prompt forbids sending.
- Lead notes contain only facts found in sources.

---

## 4. Priority scoring (needs a redesign, so settle it with the owner)

### 4.1 Current rules (for reference)

| Priority | Rule |
|---|---|
| 1 | Product / full-stack / frontend / general new-grad SWE where a TS/React/Node stack fits, posted ≤ ~10 days ago (includes full-stack at robotics cos, build-heavy forward-deployed roles) |
| 2 | Good-fit roles 11–20 days old; backend-leaning roles that still use the stack; consulting/staffing/agency; very early (2–3 person) founding roles |
| 3 | Backend/infra, systems, embedded, controls, ML-heavy, support-type; anything 21–30 days old |
| Location tweak | Toronto/GTA/remote-Canada roles drop one level unless the company is high-tier or a promising Toronto startup (NYC & Bay Area preferred) |

Problems: company quality is ignored, recency dominates fit, location is a blunt one-step penalty, reachability isn't considered, 3 buckets are too coarse.

### 4.2 Proposed: weighted points score (per user, tunable in the UI)

`score = Σ weight_i × factor_i`, sorted descending. Show the breakdown on hover so users trust it. Map to 1/2/3 bands for quick filtering.

| Factor | Example levels (0–1) |
|---|---|
| Skill fit | role track vs. the user's strengths (the owner: product/full-stack/frontend = 1.0, FDE build-heavy = 0.9, backend-in-stack = 0.6, infra/embedded/ML = 0.3) |
| Company tier | top tech / hot startup = 1.0, solid company = 0.6, low-signal (staffing, body-shop consulting) = 0.2 |
| Location | user-ranked list (the owner: NYC = SF Bay = 1.0, Toronto = 0.5, remote-Canada = 0.4) |
| Recency | decays over 30 days |
| Reachability | founder reachable / alum at company = 1.0, engineer found = 0.6, none = 0.2 |
| Experience match | new-grad explicit = 1.0, "0–2 yrs" = 0.8, unclear = 0.5 |
| Comp (optional) | below the user's floor → heavy penalty |

Company tier and reachability need data. Store a `company` record with tier, size, stage, funding and an "exempt from location penalty" flag that the user can override.

---

## 5. Data model (Postgres)

Every user-owned table has `user_id` and Row Level Security (`user_id = auth.uid()`).

- **profiles**: user_id, name, school, grad date, citizenship/visa notes (e.g. TN-eligible), target role tracks (ranked), strengths, stack, proof points (name, one-liner, when to use), target locations (ranked), excluded industries, excluded companies, min comp, start-date constraints, scoring weights (jsonb), outreach strategy overrides, notification prefs.
- **companies** (shared/global cache): id, name, domain, careers_url, ats_type (greenhouse/ashby/lever/workday/other), ats_slug, size_bucket, headcount, stage, funding, is_yc + batch, tier (global default), is_defense (bool + evidence), description, last_enriched_at.
- **user_company_prefs**: user_id, company_id, tier_override, location_exempt, excluded, notes.
- **leads**: id, user_id, company_id, role_title, location, remote_type, track, posted_at, source (simplify/yc/csjobs/ats/web/manual), source_url, apply_url, visa_note, experience_req, comp_range, notes (structured: what/size/outreach/caveats), score, score_breakdown (jsonb), priority_band, status (not_applied / applied / skipped / closed / expired / pending), status_changed_at, dedupe_key (normalized company + role + location).
- **applications**: id, user_id, company_id, lead_id (nullable), position, date_applied, status (Applied, Under review, Referred, OA, Assessment done, Take-home, Interview, Interview scheduled, Offer, Rejected, Not pursuing, Incomplete?, Expired), notes, last_activity_at.
- **application_events**: id, application_id, type (confirmation/rejection/oa/interview/offer/auto_rejected/manual), occurred_at, gmail_message_id, summary.
- **contacts**: id, user_id, company_id, name, title, contact_type (Founder, Engineer, Alum engineer, Hiring manager, Recruiter, Friend), linkedin_url, email, source.
- **outreach**: id, user_id, contact_id, lead_id/application_id (nullable; null = networking), channel (LinkedIn/Email/Event/Intro), connection_note, follow_up_message, email_draft_id, status, date_sent, follow_up_due, notes.
- **runs**: id, user_id, type (daily/manual/outreach), started_at, finished_at, status, summary, tokens_used, cost_estimate, errors.
- **source_cursors**: per user + source checkpoint (e.g. last YC job id seen, last Simplify scan time).
- **gmail_tokens**: user_id, encrypted refresh token, scopes, connected_at.
- **search_configs**: id, user_id, name, settings (jsonb, see §6.8), schedule, enabled, version, created_at; plus **search_config_versions** for history.
- **filtered_out**: id, user_id, run_id, source, company, role, url, reason (for the "why was this skipped" log).
- **extension_sites**: user_id, domain, enabled, extractor config (list URL, selectors), daily caps.

---

## 6. Architecture (recommendations; confirm with the owner)

### 6.1 Stack

Chosen for fit with the project, not just familiarity. **TypeScript end to end:** the Chrome extension must be JS/TS anyway, so one language lets the web app, background jobs and extension share types and validation schemas.

| Layer | Choice | Why |
|---|---|---|
| Repo | **pnpm + Turborepo monorepo**: `apps/web`, `apps/extension`, `packages/core` (pipeline, prompts, scoring), `packages/db` (schema), `packages/shared` (Zod schemas/types) | one source of truth for types across web, jobs and extension |
| Web app | **Next.js (App Router) + React + TypeScript** | UI + API routes + auth callbacks in one deployable |
| UI kit | **Tailwind CSS + shadcn/ui**, TanStack Table for dense lead/application tables | fast to build, fully customizable look |
| Database & auth | **Supabase** (Postgres, Google sign-in, Row Level Security, Realtime) | free tier, real Postgres, per-user data isolation built in; Realtime lets the UI update live while a run is going |
| ORM & validation | **Drizzle ORM** + **Zod** | typed SQL and migrations; Zod schemas double as Claude structured-output schemas |
| Background jobs | **Trigger.dev** (or Inngest; both have free tiers) | **[D16]** no AI runs here any more. Kept only if the app fetches no-AI job sources itself (open decision O3) |
| Hosting | **Vercel** (Hobby) for the web app | zero-config Next.js; Hobby is non-commercial, which fits friends-only use |
| AI | **[D16]** none in the app. Each user's own AI, through a **connector (MCP)** hosted by the web app, an import link, or a file upload | no per-use API bills; friends use the AI they already have |
| Extension | **WXT** (Vite-based MV3 framework) + React | **[D17] on hold** |
| Email | **Resend** for notification emails. **[D16]** Inbox reading and drafts happen in the user's own AI, so no Gmail API in the app | |

Check current free-tier limits for Supabase (inactive projects get paused), Trigger.dev/Inngest and Vercel before committing.

### 6.2 AI layer: bring your own AI **[D16]**

*The original plan (each user's own API key, encrypted, used through the Vercel AI SDK, with budgets and cost tracking) was replaced on 2026-12-13.*

- **The app makes no AI calls and stores no AI API keys.** Each user runs the app's prompts in their own AI tool, on a schedule or on demand.
- **Prompts:** the app builds **Job search**, **Outreach** and **Application tracking** prompts (and a Daily run prompt that combines them) from the user's profile and search config. Each prompt includes the hard rules (§3.5) and the exact result format. Prompts are versioned.
- **Results come back** through (a) a **connector (MCP)** hosted by the web app, (b) an **import link** (HTTP), or (c) a **file upload**. All three accept the same Zod-checked format.
- **Import keys:** each user creates their own in Settings. It's shown once, stored hashed, revocable, and can only read that user's profile, settings and queue, and write that user's rows.
- **Queue:** buttons that need the AI ("Draft outreach", "Paste a job link") add work to a per-user queue that the AI reads on its next run.
- **The app keeps the judgment-free parts:** validation, dedupe, the score (worked out from the factors the AI reports, so it's the same whichever AI is used), upkeep rules and notifications.
- **Quality check:** the evaluation set (§12.3) runs locally through Claude Code on the owner's subscription, not in CI.

### 6.3 Job sources: prefer deterministic fetches, use the LLM to judge

| Source | How |
|---|---|
| SimplifyJobs | fetch raw README server-side, parse HTML tables (no LLM needed) |
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{slug}/jobs` (public JSON) |
| Ashby | `api.ashbyhq.com/posting-api/job-board/{slug}` (public JSON) |
| Lever | `api.lever.co/v0/postings/{slug}?mode=json` (public JSON) |
| YC | public company job pages (`ycombinator.com/companies/<slug>/jobs`) from the server; the logged-in Work at a Startup list is read by the Chrome extension (§6.7) |
| csjobs.ca / Built In / web | the user's AI searches and fetches, then confirms the posting is live |

Pipeline: **fetch → normalize → dedupe → triage (fit, filters, experience, defense) → enrich survivors → score → store.** **[D16]** Triage and enrichment happen in the user's AI; whether the app or the AI does the no-AI fetches is open decision O3. Verify the public ATS endpoints still behave as described before relying on them.

### 6.4 Scheduling & background jobs

**[D16]** Runs now happen in the user's AI (for example a Claude Desktop scheduled task). The app records each run it receives, shows progress as results arrive, and warns when no run has come in for a day. The points below apply only to anything the app still runs itself.

- Runs live in the job runner (Trigger.dev/Inngest), not in web request handlers.
- One schedule per search config (user picks frequency and time), plus a "Run now" button and a dry-run mode.
- Each run is split into durable steps (fetch per source → triage batch → enrich per lead → score → save → notify) so one failure retries that step instead of restarting the run, and a timeout never loses work.
- Stream run progress to the UI (Supabase Realtime) so the user can watch leads appear.

### 6.5 Gmail

**[D16]** The app no longer connects to Gmail. The user's AI reads their inbox with its own Gmail access and sends back only message ids and short summaries. The notes below are kept for reference.

- Scopes: `gmail.readonly` + `gmail.compose` (drafts only). These are Google "restricted" scopes: an app in **Testing** mode works for up to 100 named test users (friends must be added as test users), and refresh tokens in Testing mode can expire after ~7 days. Publishing beyond that needs Google verification/security review. Verify current Google policy, and plan for a "reconnect Gmail" prompt.
- Encrypt refresh tokens at rest; never log email bodies; store only message ids + short summaries.

### 6.6 Security & privacy

- RLS on every table; service-role key only on the server.
- Users can export and delete all their data.
- Never auto-send anything; every outbound action is user-initiated.

### 6.7 Companion Chrome extension (for logged-in sites): **on hold [D17]**

*On hold since 2026-12-13. The user's own AI does the browsing; **Copy draft** / **Open LinkedIn profile** buttons replace the LinkedIn assist, and a **Paste a job link** box replaces "Save to Job Hunt". Kept for reference.*

**Why:** the server can't (and shouldn't) log into LinkedIn, YC Work at a Startup or other gated job boards. The extension runs inside the user's own Chrome, so it uses whatever sessions the user is already logged into. No passwords or cookies ever leave the browser. Each friend installs it and it uses their own logins.

**Basics**

- Chrome Manifest V3, built with WXT + TypeScript + React (popup / side panel), living in `apps/extension` and importing shared types from `packages/shared`.
- **Host permissions only for an allow-list of sites** the user enables in settings (default: linkedin.com, workatastartup.com, plus any job boards they add). It never reads other sites.
- Authenticates to the web app with the user's app session (token exchange); calls the app's API, which calls Claude. The Claude API key never lives in the extension.
- Works only while Chrome is open. If a site session expires (logout, 2FA), the extension shows "log in to X" and resumes after the user logs in.

**Mode 1: scripted flows + Claude for judgment (build first)**
Fixed, coded steps for known sites; Claude only decides/classifies/writes.

- *Scan YC Work at a Startup:* open the new-grad eng list in a background tab, scroll, extract jobs newer than the user's cursor, send to the app → same triage/enrich/score pipeline as server sources.
- *Scan other logged-in boards* the user configures (per-site extractor: list URL + selectors; can be generated with Claude's help and saved).
- *LinkedIn assist:* on a contact's profile (or opened from the app's outreach list), click Connect → Add a note, paste the drafted note, and **stop before Send**. For messages to existing connections, paste the drafted message into the box and stop. Mark the outreach row "ready to send"; when the user clicks Send, detect it and mark "Sent" with the date.
- *Capture:* a "Save to Job Hunt" button on any job posting or profile page → creates a lead or contact from the page.
- Can run on a local schedule (e.g. daily YC scan) via `chrome.alarms` while Chrome is open.

**Mode 2: agent loop (later)**

- Claude gets browser tools (open URL, read page text, click, type, scroll) via tool use and chooses each step itself, like Claude in Chrome. For one-off research on sites with no scripted flow.
- Guardrails: allow-listed sites only, per-task step and token caps, never clicks Send/Submit/Apply/Connect-send, user can watch and stop it.

**Pacing (account safety):** human-like delays, daily caps on profile visits and invites (configurable, conservative defaults), no bulk sending. LinkedIn restricts accounts that act at machine speed.

---

## 6.8 Configurable job search

Every user can control how Claude searches, without editing prompts in code. Store as `search_configs` (a user can have several, e.g. "NYC/Bay full-stack" and "Toronto startups"; each runs on its own schedule or all together).

**Settings per search config**

| Group | Settings |
|---|---|
| What to look for | role tracks (ranked), keywords to include/exclude in titles, seniority (new grad / junior / Engineer I / founding), max years of experience required, employment type (full-time, contract) |
| Where | locations (ranked; drives the location score), remote/hybrid/on-site preference, countries the user can work in + visa notes (e.g. TN-eligible) |
| Companies | excluded industries (e.g. defense) and companies, company watch-list, minimum company tier, size range, "promising startup" exemptions, min comp |
| Sources | toggle each source (SimplifyJobs, ATS APIs, YC public pages, extension-scanned sites, csjobs, web search); per-source options (e.g. Simplify categories, web-search cities/queries, extra job boards for the extension) |
| Timing | how often (daily/weekly/manual), time of day, look-back window, how old a posting can be before it expires (default 30 days) |
| Depth | enrichment depth (quick triage only vs. full notes + outreach plan), max leads added per run |
| Scoring | factor weights (§4.2) and priority band cut-offs |
| Notes & outreach | notes format template, outreach strategy by company size, proof points and when to use each, reminder lines (e.g. "mention TN for US roles") |
| Custom instructions | free-text instructions appended to the prompts (e.g. "skip roles that require a security clearance", "favor companies building dev tools") |

**UX requirements**

- Sensible defaults from the onboarding profile, so a friend can start with zero tuning.
- **Preview / dry run:** run a config without saving leads and show what it would add and why (score breakdown), so the user can tune settings.
- Explain every skipped role in a "filtered out" log (reason: experience, location, defense, duplicate…) so users can see if a filter is too strict.
- Version configs (keep history) so a bad change can be rolled back.
- **[D16]** The prompts are built from the config, and the connector serves it to the user's AI.

---

## 7. Feature list (functional; UI to be designed with the owner)

**MVP**

1. Auth (Google), invite-only allow-list.
2. Onboarding/profile editor (strengths, proof points, locations ranked, exclusions, scoring weights).
3. Leads view: filter/sort by score, status, track, location, source; quick actions (Skip, Hold, Mark applied, Request outreach). Score breakdown visible.
4. Applications view: pipeline by status, timeline of events per application, notes.
5. **[D16]** Daily run prompt (Parts A + B) for the user's AI, results received by the app, run history with summaries; Part C (digest) sent by the app.
6. **[D16]** Application tracking prompt (the user's AI reads their Gmail) + email-driven status updates + 30-day auto-reject.
7. Notifications digest.
8. **Import from the existing Google Sheet** (CSV upload per tab) so the owner keeps their history.

9. Search configuration (§6.8): settings UI, preview/dry run, filtered-out log.
10. **[D16]** "Connect your AI" settings (§6.2): create/revoke an import key, setup steps, copyable prompts.

**V2**

11. Outreach workspace: "Draft outreach" queue, contacts per company, drafted notes/emails, Copy draft / Open LinkedIn profile, follow-up reminders.
12. ~~Chrome extension, Mode 1~~ (on hold, D17).
13. Networking mode (no open role): suggested companies/people at high-tier cos and promising startups.
14. Company pages: everything about a company in one place (leads, applications, contacts, notes, tier).
15. Company watch-list → ATS polling.
16. Prompts tested on more AIs beyond Claude, admin dashboard.

**V3**

17. ~~Extension Mode 2 (agent loop)~~ (on hold, D17).

---

## 8. Import mapping from the current Google Sheet

Export each tab of the Sheet as CSV.

- **Jobs** → applications: Company, Position, Date Applied (M/D/YYYY), status (column titled with the owner's name), Notes.
- **Job leads** → leads: Priority (1/2/3), Company, Role, Location, Track, Posted, Company & outreach notes, Link, Status (Not applied / Applied / Skipped / Closed / Expired / Pending). Parse notes into what/size/outreach where possible; keep the raw text too.
- **Outreach** → contacts + outreach: Company, Role, Contact name, Contact title, Contact type, Channel, LinkedIn URL / email, Date sent, Follow-up due, Status, Notes. (Notes hold "NOTE: … || AFTER ACCEPT: …"; split them on `||`.)
- Note: one status value in the sheet is "Referred " with a trailing space; trim on import.

---

## 9. Owner's default profile (seed data)

The owner's real profile (school, location, proof points, exclusions, outreach style) is kept out of the public repo, in `docs/private/owner-profile.md` (git-ignored). Each user's profile has the same shape: education and grad date, work authorization, strengths and stack, proof points with when to use each, ranked target locations, excluded industries and companies, and outreach style.

## 10. Open decisions (ask the owner)

1. **Scoring:** which factors and weights (§4.2)? Should 1/2/3 bands stay?
2. **UI:** layout, views, density, mobile vs. desktop priority, dark mode, keyboard shortcuts.
3. ~~LLM providers to support at launch~~ (replaced by D16: bring your own AI).
4. **Notifications:** email digest, web push, or both? Time of day?
5. **Hosting & job runner:** Vercel + Supabase + Trigger.dev (or Inngest) free tiers OK, or a different provider?
6. **How generic should profiles be?** Friends may target different fields (non-SWE), so check whether tracks/filters need to be fully configurable.
7. **Outreach contact discovery:** how much should the app research people (public sources only), vs. the user pasting LinkedIn URLs?
8. **Sheet sync:** one-time import only, or keep writing to Google Sheets during the transition?
9. **Extension:** popup vs. Chrome side panel; which sites to support first beyond LinkedIn and YC Work at a Startup; default daily caps.
10. **Search config UI:** simple form with an "advanced" section, or fully exposed settings? Should friends be able to share/copy configs?

## 11. Suggested build order

*Superseded by `docs/ROADMAP.md` (rewritten 2026-12-13 for D16).*

1. Monorepo setup (Turborepo: web, extension, core, db, shared), Supabase auth, RLS, Drizzle schema + migrations, job runner wired up.
2. CSV import of the current sheet; read-only Leads & Applications views.
3. Search configs (§6.8) + lead pipeline (Simplify + ATS APIs → triage → enrich → score) with "Run now" and dry run.
4. Gmail connect + Part A status updates + 30-day rule.
5. Scheduler + notifications.
6. Outreach workspace + Gmail drafts.
7. Chrome extension Mode 1 (YC scan, LinkedIn assist, capture).
8. Multi-user polish, budgets, admin, networking mode.
9. Extension Mode 2 (agent loop).

---

## 12. How we work (instructions for Claude Code)

The owner cares about **results**, not reading code. They trust the implementation but must always understand *what* the system does and *why*, and be able to verify it works. Work accordingly:

### 12.1 Keep the project explainable

Maintain these files in the repo and keep them current with every milestone:

- `CLAUDE.md`: project rules for future sessions (stack, conventions, hard rules from §3.5, each user's import key only ever touches their own data).
- `docs/OVERVIEW.md`: plain-English map of the system (one page, no jargon): the parts, what each does, how a daily run flows. Include a Mermaid diagram.
- `docs/DECISIONS.md`: decision log. One entry per significant choice: what we chose, alternatives considered, why, date.
- `docs/STATUS.md`: what works today, what's next, known issues, how to run/test each feature.

### 12.2 Build in thin, verifiable milestones

- Before each milestone, show a short plan in plain English and agree on **acceptance checks** the owner can verify by using the app (e.g. "Import my sheet and see all my applications with the right statuses").
- Each milestone ends with something clickable, plus a short "what changed / how to try it / risks" summary (≤ 10 lines).
- Prefer working end-to-end slices over building layers in isolation.

### 12.3 Verify by results: the evaluation set

Build a **golden test set from the owner's real history** (import from their sheet + sample emails, with personal data handled carefully and kept out of the repo):

- Emails → expected classification/status (confirmations, rejections disguised as "thank you for applying", OA invites, interview scheduling).
- Postings → expected keep/skip + reason (e.g. defense company → skip; "3+ years" → skip; new-grad full-stack in NYC → keep, high score).
- Known leads → expected score band.
Run it automatically (CI and before any prompt/model change) and report a simple pass rate. The owner reviews pass/fail and the misses, not the code.

### 12.4 Shadow mode before switching over

Keep the current Claude scheduled task + Google Sheet running while the app is new. For ~1–2 weeks, run the app's Daily run prompt in parallel and produce a short comparison (leads found by one but not the other, status updates that disagree). Switch over when the app matches or beats the current setup.

### 12.5 Safety checks before friends join

- Run a security review (auth, RLS policies with tests proving user A can't read user B's data, import keys and the connector).
- Confirm no secrets or personal data in the repo.
- Onboard one friend first, then the rest.
