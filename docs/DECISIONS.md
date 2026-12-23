# Decision log

One entry per significant choice: what we chose, what else we considered, why, and when.
Newest at the bottom. Source of the questions: spec §10.

---

## D1. Hosting and job runner (spec §10.5)

- **Date:** 2026-12-09
- **Chose:** Vercel (web app) + Supabase (Postgres, auth, Realtime) + Trigger.dev (background jobs), all on free tiers.
- **Considered:** Inngest instead of Trigger.dev; running everything locally first.
- **Why:** Matches the spec. The daily pipeline is long and multi-step, so it needs a durable job runner rather than Vercel request handlers. Free-tier limits get re-checked at the start of Milestone 1.

## D2. LLM providers at launch (spec §10.3)

- **Date:** 2026-12-09
- **Chose:** Anthropic only at launch, behind the provider-agnostic `llm` module (Vercel AI SDK). Every user brings their own key.
- **Considered:** Anthropic + OpenAI + Gemini at launch.
- **Why:** One provider means one set of prompts to tune against the eval set. OpenAI/Gemini get added in a later milestone, once the eval set passes on their default models.
- **Replaced 2026-12-13 by D16:** the app no longer calls any AI API. Each user runs the AI in their own tool.

## D3. Google Sheet sync (spec §10.8)

- **Date:** 2026-12-09
- **Chose:** One-time CSV import. No write-back to the Sheet.
- **Considered:** Mirroring app changes back to the Sheet during the transition.
- **Why:** The current scheduled task keeps writing the Sheet during shadow mode, so the Sheet stays current without the app touching it.

## D4. Priority scoring (spec §10.1)

- **Date:** 2026-12-09
- **Chose:** Weighted points score (spec §4.2 factors, weights tunable per user), mapped to 1/2/3 bands for quick filtering. The per-factor breakdown is shown in the UI.
- **Considered:** A score with no bands; keeping the current 3-bucket rules.
- **Why:** The current rules ignore company quality and over-weight recency. Bands keep the quick "show me the 1s" habit.
- **Still open:** Exact default weights and band cut-offs. We'll tune them with the eval set in Milestone 4.

## D5. Notifications (spec §10.4)

- **Date:** 2026-12-09
- **Chose:** Email digest in the morning (~8am local), sent only on days something matters, plus an in-app list. Web push later.
- **Considered:** Email + web push from the start; in-app only.
- **Update 2026-12-22 (M7):** the email goes out right after the user's AI finishes its daily run, not at a fixed time, so the user picks the time through their AI's schedule. No run that day means no email.

## D6. Who the app is for (spec §10.6)

- **Date:** 2026-12-09
- **Chose:** New-grad SWE job seekers only for now. Sources, prompts and defaults are tuned for that.
- **Considered:** Configurable for any tech role; fully generic (any field).
- **Why:** Keeps the scope small. Other roles and fields are a future conversation, so the data model shouldn't hard-code SWE where that's cheap to avoid (for example, tracks are data, not an enum).

## D7. Search config UI (spec §10.10)

- **Date:** 2026-12-09
- **Chose:** A simple form (roles, locations, sources, schedule) with an "Advanced" section (weights, models, budgets, custom instructions). Users can copy a config to start their own.

## D8. Chrome extension details (spec §10.9)

- **Date:** 2026-12-09
- **Chose:** Deferred. We'll decide popup vs. side panel, first sites and daily caps at the start of the extension milestone.
- **Updated 2026-12-13:** the extension itself is on hold (D17).

## D9. Open source (public repo)

- **Date:** 2026-12-09
- **Chose:** A public GitHub repo from day one. Personal details (the owner's profile seed, the full original spec, private notes) live in `docs/private/`, which is git-ignored but still visible in Obsidian. The public spec uses generic wording.
- **Considered:** Private first and public at Milestone 10; public with everything included.
- **Why:** Anything pushed publicly stays in git history even after deletion, so personal data never enters the repo at all. The same applies to secrets, so secret scanning runs before every commit and in CI from Milestone 1.

## D10. License

- **Date:** 2026-12-09
- **Chose:** MIT.
- **Considered:** AGPL-3.0, Apache-2.0.

## D11. Next.js 16: Cache Components off for now

- **Date:** 2026-12-09 (Milestone 1)
- **Chose:** Next.js 16.5 with `cacheComponents` switched **off**, and `proxy.ts` (Next 16's new name for middleware) for the sign-in redirect.
- **Considered:** Keeping the new Cache Components default on.
- **Why:** Every page reads the signed-in session, so Cache Components would only add `<Suspense>` boilerplate and build-time errors right now. Revisit in Milestone 2 when real pages exist.

## D12. Database conventions

- **Date:** 2026-12-09 (Milestone 1)
- **Chose:** Every user-owned table, including child tables (application events, config versions), has its own `user_id`. Child rows link to their parent with a two-column key (parent id + user id), so a row can never point at another user's row. Application statuses are a lookup table, and lead statuses and sources are Postgres enums. RLS policies live in a hand-written migration (`0001_rls.sql`), and a test fails if any table is missing RLS or isn't listed in `schema.ts`.
- **Also:** The allow-list check also requires a **confirmed** email, so an unconfirmed email/password sign-up can't pose as an invited user. Gmail tokens are server-only, so even their owner can't read them from the browser.
- **Why:** Simple, uniform RLS (`user_id = auth.uid()`) on every table is easy to test and hard to get wrong.

## D13. Free-tier limits (re-checked 2026-12-09)

| Service | Free tier | What it means for us |
|---|---|---|
| Supabase | 500 MB database, 50,000 monthly users, 1 GB file storage, 2 active projects. **Paused after 1 week without activity.** | Plenty of room. The pause stops mattering once the daily run starts (M7); until then, a week away means un-pausing in the dashboard. |
| Trigger.dev | $5 of compute credit a month, ~20 concurrent runs (the docs say 10). Tasks **stop** when the credit runs out (no surprise bill). | The test job costs a fraction of a cent. Re-check the cost per daily run in M4/M7. |
| Vercel Hobby | Functions up to 300 s, 2 GB memory, non-commercial use only. Over the limits, the account may be paused (no bill). | Fine for friends-only use. Long work goes to Trigger.dev anyway. |

Sources: [Supabase pricing](https://supabase.com/pricing), [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [Trigger.dev pricing](https://trigger.dev/pricing), [Trigger.dev limits](https://trigger.dev/docs/limits), [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Vercel function limits](https://vercel.com/docs/functions/limitations).

## D14. UI direction (spec §10.2, was O1)

- **Date:** 2026-12-11 (start of Milestone 2)
- **Chose:** Linear's way of working: a dense table with a detail side panel and keyboard shortcuts for triage (j/k to move, s = Skip, h = Hold, a = Mark applied). The look is Milestone 1's plain style: the system font, soft grey borders, rounded buttons, and light or dark following the computer's setting. Desktop first; it should still be usable on a phone, but isn't designed for it.
- **Considered:** a dark page with big serif titles and monospace text (built first, then dropped: Nathan found it "too techy" once he saw it); Linear's own dark look; a card / kanban board; mobile-first.
- **Why:** Triaging dozens of leads a day is fastest in a dense table with the keyboard. Nathan preferred M1's plain look after trying the serif + monospace one.
- **Updated:** 2026-12-11, same day: look changed from serif + monospace to M1's plain style.

## D15. Cache Components on (revisits D11)

- **Date:** 2026-12-11 (Milestone 2)
- **Chose:** Next.js Cache Components and Partial Prefetching switched **on**. Each app page's frame (sidebar, title, loading outline) is pre-built and shown instantly; your data streams in a moment later.
- **Considered:** Keeping it off and relying on the loading outline alone.
- **Why:** Now that real pages exist, the frame is worth pre-building, and the build checks that slow data never blocks a page. The cost is one pattern every page must follow (data inside a `<Suspense>` placeholder), which the build enforces.

## D16. Bring your own AI: the app makes no AI calls (replaces D2, changes D1)

- **Date:** 2026-12-13 (between Milestones 2 and 3)
- **Chose:** Each user runs the searching, research and drafting in their own AI tool (Claude Desktop scheduled tasks for Nathan; any AI for friends) on a subscription they already pay for. The AI sends results to the app through a **connector (MCP)**, an **import link** or a **file upload**, using a personal **import key**. The app builds the prompts (Job search, Outreach, Application tracking) from each user's profile and settings, and does everything that needs no AI: checking, de-duplicating, scoring, upkeep rules, views and the digest email. Buttons that need the AI (for example "Draft outreach") add to a **queue** the AI picks up.
- **Considered:** the original plan (the app calls the Claude API with each user's own API key, about $15–40 a month per user); cheaper API settings (Haiku only, batch pricing: a few dollars a month); other AI providers or local models.
- **Why:** Nathan doesn't want to pay per use when his Claude subscription already runs today's job search. It also means less to build and secure: no API keys, budgets or cost tracking, no Gmail connection inside the app (so no Google security review for friends), and no extension.
- **What it changes:** Milestones 3–10 rewritten in [[ROADMAP]]. The Vercel AI SDK and model settings leave the stack. Trigger.dev may stay only for fetching job sources that need no AI (O3). The evaluation set runs locally through Claude Code, not in CI. Full write-up: [[AI-APPROACH]].

## D17. Chrome extension on hold (old Milestones 9 and 11)

- **Date:** 2026-12-13
- **Chose:** No extension for now. **Copy draft** and **Open LinkedIn profile** buttons replace the LinkedIn assist, and a **Paste a job link** box replaces "Save to Job Hunt". Browsing logged-in sites is left to the user's own AI.
- **Considered:** building the extension anyway for one-click saving and auto-pasting notes.
- **Why:** with D16, the user's AI already does the browsing, and the manual steps cost one paste each. That saves two milestones, a browser-store review and the extension security work. We can come back to it if the manual steps get annoying.

## D18. One-go run for Milestones 3–9 (process)

- **Date:** 2026-12-15
- **Chose:** Claude writes each milestone plan and goes straight on (no "go" wait). Claude and helper agents run each milestone's QA checklist on the real app (local and live, with made-up test accounts) and record the results in each report. Nathan does one combined hands-on pass at the end, including M2 with his real Sheet, and signs everything off then. Claude pushes and deploys after each milestone once every test and CI pass. Steps only Nathan can do (shadow mode, a friend's trial, connecting his own Claude) are left for him and listed in [[00-START-HERE]].
- **Considered:** keeping the per-milestone gate (plan "go" + Nathan's QA before the next milestone).
- **Why:** Nathan wanted to use his remaining usage to finish the build in one go.

## D19. The app fetches no-AI job sources itself (was O3)

- **Date:** 2026-12-15
- **Chose:** The app reads the SimplifyJobs list and Greenhouse / Ashby / Lever job feeds itself on a free schedule, and leaves new postings for the user's AI to judge.
- **Considered:** the AI does all searching.
- **Why:** Every AI sees the same postings, and the user's AI does less work.

## D20. Outreach contacts come from public sources, found by the user's AI (was O2)

- **Date:** 2026-12-15
- **Chose:** The Outreach prompt has the user's AI search public pages (YC pages, team pages, web results linking public LinkedIn profiles) and save each name with its source link. The AI may draft right away, but each found contact is marked "Found by your AI" until the user confirms it, and the Outreach page asks for that confirmation before sending (M8). Pasting a link is the fallback for people they already know.
- **Considered:** only people the user pastes in.

## D21. No hands-on QA by Nathan (process, replaces the QA part of D18)

- **Date:** 2026-12-21
- **Chose:** Nathan doesn't run QA checklists. A milestone is signed off when CI is green, Claude (with helper agents) has run its QA checklist on the real app with made-up test accounts, and the results are in the report. This covers M2 onwards. Claude finishes the remaining milestones without stopping.
- **Considered:** a 5-minute check of only what needs him (real Google sign-in, importing his real Sheet).
- **Why:** Nathan found the checklists too slow.
- **Risk accepted:** Google sign-in and his real Sheet data are only tested when he uses the app. Reports still list anything that only he can check, as 🟨, never as a blocker.

## D22. Use less of Nathan's Claude usage (process)

- **Date:** 2026-12-21
- **Chose:** one fresh session per milestone, one at a time; build sessions on Sonnet; QA through automated tests with at most one screenshot per new page; only a report per milestone (no plan file), other docs only on big changes. The paused M4–M8 sessions are resumed one at a time to finish their own milestone.
- **Why:** the long single session plus six parallel sessions used Nathan's usage too fast.

## D23. Independent code review at the end of every milestone (process)

- **Date:** 2026-12-21
- **Chose:** after CI is green, the build session runs a separate `code-reviewer` agent (`.claude/agents/code-reviewer.md`, on Opus) over the milestone's changes. It checks the hard rules, data isolation, bugs and whether tests prove what they claim. Every 🟥 finding is fixed before sign-off; findings go in the report.
- **Why:** with no hands-on QA (D21), a second pair of eyes that didn't write the code catches what the builder missed.
- **Cost:** one extra helper agent per milestone, read-only, report capped at 40 lines.

## D24. The app gets a game mode: Office Tower (product direction)

- **Date:** 2026-12-22
- **Chose:** add a pixel-art, turn-based "Office Tower" game as a new skin over the same data and actions. Apply, Outreach and Follow-up are cards; you do the real action in the app's normal table and the game turns it into damage. Classic view stays. Currency is cosmetic only. First build is 5 floors and 3 cards (Milestone 10); reply jackpot, streaks, achievements and upgrade items come later.
- **Considered:** a Phaser game engine (rejected: a card game needs layout and animation, and it makes reusing the real tables harder); rewarding volume (rejected: quality multipliers, a repeat penalty and an Outreach cap instead).
- **Why:** the tooling made applying easier, but it is still boring. Nathan wants colour, sound and a reason to come back.
- **Hard rules unchanged:** the game never sends or applies anything and makes no AI call. "Phone a Friend" is dropped (it would break "cosmetic only").
- **Design source:** `docs/mockups/office-tower-mock.html`.

---

## Still open

Nothing open right now.
