# Milestone 10: Office Tower, the core game (plan)

**Status:** Built, see [[M10-report]]. Built on Sonnet (D22). Look and feel: [[office-tower-mock]] (`docs/mockups/office-tower-mock.html`).

## Review card (Nathan: read only this part)

- **What you get:** a new **Play** page where your job hunt is a pixel office-tower game. Climb 5 floors from HR to CEO. The old app stays, with a **Classic view** button on every game screen.
- **How it works:** you play a card (Apply, Outreach, Follow-up). It opens your real table. You do the real thing, tap the usual button ("I applied", "I sent it", "I followed up"), and the game turns that into damage. The game never sends or applies anything.
- **New mechanic:** Outreach to a company, then Apply there, gives ×1.5 (Referral).
- **Also in:** enemy weaknesses, combo, Morale, coins, XP and levels, a tower map, and Your office (suits and desk items, cosmetic only).
- **Left out on purpose:** reply jackpot, streaks, achievements, items and upgrades, rejection handicaps, floors 6 to 10, Cold email card, music, final art.
- 🟥 **Decide:** nothing. Say "go" and a fresh Sonnet session builds it.
- 🟨 **Risks:** art is placeholder (sprites drawn in code, like the mock). Balance numbers are first guesses; you tune them after playing a few days.
- **Tests promised:** damage rules, reward-once, data isolation, one browser run-through, no send tool, no AI call.

---

*Everything below is reference for the build session.*

## Decisions this plan rests on (also D24 in DECISIONS)

- Theme: Office Tower. One run = one play session; quitting ends it (reopening within 12 hours resumes an unfinished run).
- 5 floors: HR Gatekeeper, Intern, Recruiter, Manager, CEO. 3 cards, 3 Energy per turn, a soft Morale bar (0 = "clocked out early", keeps 90% of coins).
- Currency is cosmetic only. No "Phone a Friend".
- Damage = base (Apply 6, Outreach 10, Follow-up 8) × quality × enemy trait × combo × repeat penalty (×0.7) × Referral (×1.5) × crit (1 in 6, ×1.5). Quality: Apply uses the lead's existing score band, Outreach uses contact warmth, Follow-up uses days quiet. Combo: +0.25 for each different card type in a row, max ×2. CEO shield: ×0.6 until combo reaches 1.5.
- Numbers live in one file in `packages/core` as pure functions, so they are easy to tune and test.

## Build

1. **Game rules** (`packages/core`): damage, enemies, combo, Morale, rewards. Pure code, no UI.
2. **Database** (migration 0007): `game_profile` (coins, xp, level, equipped suit, owned items), `game_runs` (floor, Morale, state, started and ended), `game_rewards` (one row per real action, unique, so replaying or refreshing can never pay twice). RLS on all three.
3. **Play page** (`apps/web`, plain React and CSS, no game engine): battle screen, tower map, Your office, as in the mock. Card popups reuse the app's real leads, contacts and follow-up tables, scrollable, with every column and a row detail view. The row buttons call the app's existing actions. **Links ready:** the company or role in an Apply row links to the real posting (new tab); an Outreach contact links to their real profile or the place to send (LinkedIn profile, email), and the row detail shows that contact's saved AI drafts (LinkedIn note, after-accept message, cold email) with Copy buttons, as on the existing Outreach page. A row with no link says so. The game still never sends or applies.
4. **Feel:** hit flash, shake (of an inner layer, never the scaled stage), number pop, confetti, floor-clear stamp, sounds made in the browser (on by default at low volume, mute button, Calm mode with no shake or flash). Daily cap on Outreach cards.
5. **Classic view** link on every game screen, and a "Play" entry in the sidebar.

## Not building (written down so we don't drift)

Reply jackpot, streak plant, achievements, upgrade items (AI Agent, Sticky Note), rejection handicaps, Cold email card, floors 6 to 10, music, real art.

## Acceptance checks

- Outreach to a company, then Apply there: damage shows "Referral ×1.5".
- HR takes half damage from Apply and 1.5× from Outreach; Manager is weak to Follow-up.
- In the Apply popup, clicking a lead opens its real posting. In the Outreach popup, a contact opens their profile, and the row detail shows the saved drafts with Copy.
- Marking something done in the popup also updates the real record, exactly as the normal page does.
- Replaying or refreshing never pays the same real action twice.
- Clearing all 5 floors ends the run with the "You're hired" screen and saves coins and XP; buying a suit or desk item survives a reload.
- One user can't see or change another's game data.
- Classic view returns to the normal app with no change in numbers.

## Tests

- **Unit:** damage and combo cases (weakness, resist, repeat, Referral, shield, crit with a fixed random seed), Morale and "clocked out", coin and XP rewards.
- **Database:** RLS for the 3 new tables; the unique reward key blocks a duplicate.
- **Browser (Playwright):** one run through Outreach, Apply, floor clear, tower map, buy a desk item, Classic view; one screenshot per new page.
- **Rules:** the connector still has no send tool; the app still makes no AI call; no secrets or personal data in the repo.
- **Code review (D23):** `code-reviewer` agent before sign-off.

## QA (Claude runs it, D21)

Run the checks above against the running app with test accounts, record the results in the report, and attach the three screenshots. 🟨 Only Nathan can judge: whether it feels fun on his real data, and how it plays after a few days.

## Report

`docs/milestones/M10-report.md` from the template, including a small Mermaid diagram of the 3 new tables and `docs/DATABASE.md` updated. One line in START-HERE.
