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

---

## Still open

### O2. How outreach contacts are found (spec §10.7)

Nathan asked whether the app will find contacts on its own. Proposed answer:

- **Yes, the app finds contacts.** The server searches **public** sources: YC company pages, team/about pages, and web search results that link to public LinkedIn profiles (for example "alum of your school, engineer at X"). It proposes names with the source link, and you confirm before anything is drafted.
- **What the server can't do:** log into LinkedIn and search it (for example LinkedIn's alumni tool). That would break LinkedIn's rules and the spec's hard rule about storing sessions. The Chrome extension (later) can run that search inside *your* logged-in browser and send the results back to the app.
- **Pasting a URL** is only a fallback for people you already know (a friend, someone you met at an event).

**Needed by:** the start of the Outreach milestone (Milestone 8).
