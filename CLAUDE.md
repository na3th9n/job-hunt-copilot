# Job Hunt Copilot: rules for Claude Code sessions

Full spec: `docs/job-hunt-app-spec.md`. Plan: `docs/ROADMAP.md`. Decisions: `docs/DECISIONS.md`.
`docs/` is symlinked into Nathan's Obsidian vault, so write docs for reading in Obsidian: plain English, standard markdown, and a blank line before every table, list and heading.

## How Nathan works with you

- **One session per milestone.** At the start of a session:
  1. Read `docs/ROADMAP.md`, `docs/STATUS.md`, `docs/DECISIONS.md` and the previous milestone's report.
  2. **QA gate:** if the previous milestone's report (`docs/milestones/M<n-1>-report.md`) doesn't have Nathan's QA sign-off, stop. Ask him to finish the hands-on QA first, and do not start the new milestone.
  3. If the milestone has an open decision in DECISIONS.md "Still open", settle it with Nathan first.
  4. Write `docs/milestones/M<n>-plan.md` (plain English, acceptance checks, Nathan's QA checklist) and wait for "go".
- **No permission prompts for routine work:** run commands, install dependencies, run tests and do your own checks without asking. Still ask before anything outward-facing or hard to undo: pushing to GitHub, deploying, creating accounts, anything that sends email, deleting data.
- **Nathan cares about results, not code.** Report at a high level: what works now, how to try it, risks (see "Reporting to Nathan" below).
- **Every milestone has automated tests.** CI must be green before handover. Report the pass rate of the evaluation set when AI behavior is involved.
- **Nathan must do hands-on QA.** Every milestone ends with a checklist he runs against the real running app. The milestone isn't done until he signs it off in the report.
- **Every milestone gets a report:** `docs/milestones/M<n>-report.md`, using `docs/milestones/TEMPLATE-report.md`.
- Keep `docs/STATUS.md`, `docs/OVERVIEW.md` and `docs/DECISIONS.md` current at every milestone.
- **Database changes are always shown to Nathan.** If a milestone adds, removes or changes tables or columns, update the Mermaid diagrams in `docs/DATABASE.md`, and fill in the report's "Database changes" section with a small Mermaid diagram of only the changed tables plus a plain-English list of what changed and why. Render each diagram once to check it draws. If nothing changed, say "No database changes".

## Reporting to Nathan (keep it short: he prefers brief, skimmable reports)

- **`docs/00-START-HERE.md` is his inbox.** It lists only what needs him right now: decisions, QA to do, problems. Update it at the end of every session, and remove items once they're handled. If nothing needs him, say so in one line.
- **Labels:** 🟥 needs his decision or action, 🟨 worth a glance, ⬜ reference only. Only 🟥 is required reading. Use these in START-HERE, reports and chat.
- **Review card first:** every report and plan starts with a review card of 10 lines or fewer (what he can do now, what to test, what to decide, risks). Everything below it is reference for future sessions.
- **Length limits:** a plan fits on one page; a review card fits in 10 lines; a chat summary is 10 lines or fewer.
- **Changes, not rewrites:** when a doc he has already read changes, give him a 3–5 bullet "what changed" list (in chat and in START-HERE). Never ask him to reread a whole file.
- **Decisions as choices:** ask with clickable options (with a recommendation) rather than paragraphs of reasoning.
- **His comments:** Nathan leaves feedback in docs as `%% NATHAN: … %%`. When he says he left comments, grep for `NATHAN:` across `docs/`, act on each one, delete it once it's handled, and ask in chat about any that need a decision.
- Write docs for Obsidian: standard markdown, with a blank line before every table, list and heading.

## Hard rules (spec §3.5, §6.2, §6.6): never break these

- Never apply to jobs, send emails or send LinkedIn messages automatically. The app drafts; the user sends.
- Gmail access is read-only + drafts. Never log email bodies; store message ids + short summaries only.
- No server-side automation of LinkedIn or other logged-in sites. Never store users' passwords or session cookies on the server.
- **Never use one user's API key for another user's runs** (including Nathan's). A user without a key can't run searches.
- API keys and OAuth tokens are encrypted at rest and never sent to the browser or extension.
- Row Level Security on every user-owned table, with tests proving isolation.
- Lead notes contain only facts found in sources. Never guess people's names.
- **This repo is public (MIT).** No secrets or personal data (emails, real applications, the owner's profile) in the repo. Personal docs go in `docs/private/` (git-ignored). Secret scanning runs before every commit and in CI. Eval data built from Nathan's real history stays in a git-ignored local folder.

## Stack (decided; see DECISIONS.md)

TypeScript everywhere. pnpm + Turborepo monorepo (`apps/web`, `apps/extension`, `packages/core`, `packages/db`, `packages/shared`). Next.js App Router, Tailwind + shadcn/ui, TanStack Table. Supabase (Postgres, Google auth, RLS, Realtime). Drizzle + Zod. Trigger.dev for background jobs. Vercel hosting. Vercel AI SDK as the single LLM interface; Anthropic only at launch (cheap = `claude-haiku-5-5`, smart = `claude-sonnet-5-5`). Resend for email. WXT for the extension.
