# Milestone 10: Office Tower, the core game (report)

**Dates:** 2026-12-22 → 2026-12-23
**Status:** Built, tested and committed locally. Not pushed or deployed (waiting for Nathan's OK). Signed off by Claude (D21) once CI is green after the push.

## Review card (Nathan: read only this part)

- **You can now:** open **Play** in the sidebar and climb 5 floors, HR to CEO. Play a card (Apply, Outreach, Follow-up), your real table opens, you do the real thing, tap "I applied / I sent it / I followed up", and it becomes damage. **Classic view** is one click away on every game screen.
- **New:** Outreach to a company, then Apply there, gives **Referral ×1.5**. Enemy weaknesses, combo, Morale, coins, XP, tower map, and Your office (suits and desk items, cosmetic only).
- **Feel:** hit flash, shake, number pop, confetti, floor-clear stamp, browser-made sounds (mute button), **Calm mode** (no shake, flash or sound), at most 5 Outreach cards a day.
- 🟥 **Decide:** may I push and deploy it? (Migration 0007 adds three game tables.)
- 🟨 **Risks:** art is placeholder, drawn in code in one file (`sprites.ts`) so final art swaps in without touching rules. Balance numbers are first guesses: tune them after a few days of play.
- 🟨 **Only you can judge:** whether it feels fun on your real data.
- **Tests:** 148 unit (core), 26 unit (db), 18 (web), 316 database, 37 browser. All green. Code review: 2 🟥 found and fixed.
- **Files worth a look:** `packages/core/src/game/rules.ts` (all balance numbers), `apps/web/src/app/(app)/play/actions.ts` (reward-once logic), `apps/web/src/app/(app)/play/play-view.tsx` (the screen), `apps/web/src/app/(app)/play/sprites.ts` (art), `packages/db/migrations/0007_m10_game.sql`.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| `packages/core/src/game/rules.ts` | Pure rules: damage (base × quality × enemy trait × combo × repeat ×0.7 × Referral ×1.5 × crit 1 in 6 ×1.5), CEO shield, enemies, Morale and clocked-out (keep 90% of the run's coins), coin and XP rewards, levels, shop prices. Random numbers are injected, so tests use a fixed seed. |
| Migration 0007 | `game_profile`, `game_runs`, `game_rewards`, with RLS and checks. One active run per user. |
| `play/actions.ts` | `claimCard` re-checks the real record (lead is applied, message is sent), pays once per real action through a unique key, then updates the run. Also end turn, quit, shop, Calm and sound settings. |
| `play/load.ts` | Builds the three card decks from the real leads, contacts and outreach rows. Already-paid items are left out. |
| `play/play-view.tsx` | Battle, Tower map, Your office. Card popups are real-size scrollable tables with every column, row details, links, and Copy buttons for drafts. Row buttons call the app's existing `setLeadStatus` and `setOutreachStatus`. |
| `play/sprites.ts` | All art as code (placeholder). Rules never import it. |
| Nav | "Play" in the sidebar. "Classic view" button on every game screen. |

How the pieces line up with the plan: Apply quality uses the lead's score band, Outreach uses contact warmth (friend or alum warm, recruiter or hiring manager direct, others cold), Follow-up uses days quiet. The shake moves an inner layer (`.ot-shaker`), never the stage that carries the scale; a browser test watches for this.

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| `game-rules.test.ts` (21) | Weakness, resist, repeat, Referral, shield, crit with a fixed seed, combo, Morale, clocked-out, coins, XP, levels | ✅ |
| `game-guards.test.ts` (3) | Connector has no send, apply or game tool; game code has no AI, network or email call; rules never import sprites | ✅ |
| `game.test.ts` (db, 5) | Unique reward key blocks a duplicate; one active run; no cross-user reward; checks on coins, state and kind | ✅ |
| `rls.test.ts`, `delete-user.test.ts` (db) | Existing isolation tests now cover the 3 new tables (reading, updating, deleting, moving rows, outsiders, signed-out) and "delete my data" removes them | ✅ |
| `m10.spec.ts` (browser, 2) | Start run, Outreach (real row becomes sent), Apply there (Referral ×1.5), reload resumes without paying twice, floor clear, win, "You're hired", shop item survives reload, Calm mode saved, Outreach cap, Classic view, stage never gets the shake class | ✅ |
| Everything else | Typecheck, lint, unit, database, secret scan, all 37 browser tests | ✅ |

### My own checks

Ran the acceptance checks from the plan on the running app with a made-up user, and looked at the screenshots in `docs/milestones/M10-screens/` (start, popup, battle, "you're hired", tower map, office).

| Acceptance check | Result |
|---|---|
| Outreach, then Apply there: "Referral ×1.5" | ✅ browser test |
| HR half from Apply and 1.5× from Outreach; Manager weak to Follow-up | ✅ unit tests, and the first hit in the browser showed "weak ×1.5" |
| Marking done in the popup updates the real record | ✅ checked in the database in the browser test |
| Replay or refresh never pays twice | ✅ reload keeps coins; unique key tested in the database |
| Clearing 5 floors ends with "You're hired" and saves coins and XP; shop purchase survives reload | ✅ |
| One user can't see or change another's game data | ✅ database tests |
| Classic view returns to the normal app, numbers unchanged | ✅ |

### Code review

| Finding | Severity | Outcome |
|---|---|---|
| Second and later follow-ups never appeared (the deck hid them as already paid) | 🟥 | Fixed: due follow-ups are no longer filtered by earlier rewards |
| Outreach links and drafts missing from the popup | 🟥 | Fixed: LinkedIn link, email, connection note, after-accept message and email draft with Copy; posting link on the company name |
| Server errors could leave the game locked | 🟨 | Fixed: errors are caught and unlock the game |
| `version` written but not compared (two tabs could undo a move) | 🟨 | Fixed: updates now require the version they read |
| Refresh threw the new deck away; load errors looked like empty decks | 🟨 | Fixed |
| No way to quit a run | 🟨 | Fixed: "Quit run" button (coins already earned are kept) |
| Reward, run and profile are separate writes, not one transaction; a failure between them can lose a reward | 🟨 | Left as known issue: cosmetic only. A Postgres function would make it atomic. |
| No test claims the same real action twice through `claimCard` | 🟨 | Left as known issue: the unique key itself is tested, and reload-doesn't-repay is tested |
| One sent message could pay as Outreach and as Follow-up if the action is called directly; days quiet is sent by the browser | ⬜ | Left: cosmetic |

## Database changes

```mermaid
erDiagram
    USERS ||--|| game_profile : has
    USERS ||--o{ game_runs : plays
    game_runs ||--o{ game_rewards : "paid out by"
    game_profile {
        uuid user_id PK
        int coins
        int xp
        text suit
        jsonb owned
        jsonb desk
    }
    game_runs {
        uuid id PK
        text state
        smallint floor
        int enemy_hp
        int morale
        int version
    }
    game_rewards {
        uuid id PK
        uuid run_id FK
        text action_key "unique per user"
        text kind
        int damage
    }
```

- `game_profile`: your coins, XP, level, suit, what you own, what is on your desk, Calm and sound settings.
- `game_runs`: one play session (floor, enemy health, Morale, energy, combo, which companies you reached out to). At most one active run.
- `game_rewards`: one row per real action that paid out. The unique key stops the same action paying twice.
- All three are yours only (RLS), included in "Export my data" and removed by "Delete my data". Full picture in [[DATABASE]].

## Decisions made

[[DECISIONS]] D24 (already written). No new decisions.

## Known issues and risks

- A user could edit their own game rows through the database API (coins, rewards). Accepted: the game is cosmetic and nothing in the real app depends on it.
- Placeholder art and balance numbers. Fonts are the system's, not a pixel font.
- Not built, on purpose: reply jackpot, streaks, achievements, upgrade items, rejection handicaps, Cold email card, floors 6 to 10, music.

## Cost so far

No AI tokens in the app (it makes no AI calls). No new paid services.

## Notes for the next milestone

Final art goes into `sprites.ts` only. Tune the numbers in `rules.ts`. Things that were left out are listed above and in D24.
