# Milestone 3: Profile, search settings, "Connect your AI" (report)

**Dates:** 2026-12-15 → 2026-12-15
**Status:** Done. Deployed 2026-12-15, QA run by Claude, signed off 2026-12-21 (D21).

## Review card (Nathan: read only this part)

- **You can now:** in **Settings**, edit your profile; create, copy, switch off and delete **searches**; roll a search back to an older version; create and revoke **import keys** for your AI.
- 🟨 **Optional:** whenever you next use the app, create an import key in Settings → Connect your AI; you'll need it for M4.
- 🟥 **Decide:** nothing.
- 🟨 **Risks:** nothing uses the searches or keys yet; your AI starts using them in M4. Score weights are my proposed defaults (skill fit and company tier count most), and you can change them per search.
- **Tests:** 201 passing (14 shared, 39 importer, 134 database, 14 browser). No AI involved, so no eval set.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Settings tabs | Settings now has three tabs: Profile, Searches, Connect your AI. |
| Profile editor | Name, school, grad date, work authorization, start date, minimum pay, ranked tracks and locations, excluded industries and companies, strengths, stack, proof points (add / remove), outreach style. Lists are one item per line; order = rank. |
| Searches | Several searches per user. Simple part: tracks, locations, title keywords to include or skip, seniority, most years of experience, remote, sources, schedule. **Advanced:** score weights (0–10), priority-band cut-offs, look-back and expiry days, most leads per run, minimum pay, exclusions, company job boards to watch, custom instructions. A new search is filled in from your profile. |
| History | Every save keeps a version. **Restore** saves an old version again as the newest one, so nothing is ever lost. |
| Connect your AI | Create a named key: shown once with a Copy button, then listed only by its first 12 characters, with created / last used dates. Revoke greys it out. At most 10 active keys. |
| Clean-up | Removed the old plan's unused parts: the `gmail_tokens` and `extension_sites` tables and the token / cost columns on `runs` (all were empty on the live site). |

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| Shared settings rules (14) | Defaults; a new search takes your profile's tracks and locations; bad values are refused (no sources, weight 11, band 1 below band 2, time "25:00", unknown job board, unknown setting); profile checks. | ✅ |
| Database (118 + 9) | Everything from M1–M2, plus: a key is returned once and only its hash and prefix are stored; the owner can't read the hash; each user sees only their own keys; keys can't be inserted, edited or deleted directly; only the owner can revoke; outsiders and signed-out visitors can't create keys; every search save keeps a version and Restore brings the old settings back; one user can't save over another's search; the old tables are gone. | ✅ |
| Browser (14) | M1–M2 tests, plus: edit profile → refresh → stuck; create search (filled from profile), copy, rename, change a weight, restore the old version, refresh → old weight back; no sources → clear error; create key → shown once → gone after refresh (not in the page at all) → revoke → create another. Passed twice in a row. | ✅ |
| Typecheck, lint, secret scan | | ✅ |

### My own checks (QA checklist run, D18)

On the local app with a made-up test account:

- ✅ 1. Profile: changed school, tracks and locations, saved, refreshed: changes stuck.
- ✅ 2–3. Searches: created a search (filled from the profile); copy, weight change and restore run in the browser tests above.
- ✅ 4–5. Keys: page renders; create, shown once, revoke, create again run in the browser tests above.
- ✅ 6. A second account can't see the first account's searches or keys: database tests above.
- Looked at all three pages in dark mode: plain M1 style, readable.

## Nathan's hands-on QA (at the end of the one-go run)

On the live site:

- [ ] 1. Settings → Profile: change something (add a proof point, reorder locations), Save, refresh: it stuck.
- [ ] 2. Settings → Searches: **New search**, name it "NYC full-stack", Save. Press **Copy**, rename the copy "Toronto startups", change its locations, Save.
- [ ] 3. On the first search, open **Advanced**, change a weight, Save. In History, press **Restore** on the version before: the weight is back.
- [ ] 4. Settings → Connect your AI: create a key. It shows once; after you leave and come back, only its first characters show.
- [ ] 5. Revoke it: it shows "Revoked". Create a new one and keep it for M4.

**Signed off:** ✅ 2026-12-21, on CI + Claude's QA run (D21: Nathan skips hands-on QA). Not yet tried with Nathan's real Google sign-in and real Sheet (🟨).

## Database changes

```mermaid
erDiagram
    USERS ||--o{ IMPORT_KEYS : "has"
    IMPORT_KEYS {
        uuid id PK
        text name
        text prefix "first 12 characters"
        text key_hash "SHA-256, never readable from the browser"
        timestamptz last_used_at
        timestamptz revoked_at
    }
```

- **Added `import_keys`:** keys your AI uses to send results (D16). Only the hash is kept; keys are made and revoked through two database functions (`create_import_key`, `revoke_import_key`).
- **Added `save_search_config`:** a database function that saves a search and its version in one step, as the signed-in user (so Row Level Security still applies).
- **Removed `gmail_tokens` and `extension_sites`:** the old plan needed them (app reads Gmail; Chrome extension). Both empty.
- **Removed `runs.tokens_used` and `runs.cost_estimate`:** the app makes no AI calls (D16). Always zero.

## Decisions made

- [D18](../DECISIONS.md): one-go run for M3–M9. [D19](../DECISIONS.md): the app fetches no-AI job sources (was O3). [D20](../DECISIONS.md): contacts from public sources (was O2).
- Proposed default score weights (D4): skill fit 3, company tier 3, location 2, experience 2, recency 1, reachability 1, pay 1; priority 1 from score 70, priority 2 from 50. Tunable per search.

## Known issues and risks

- The searches' `updated_at` column isn't changed on save (each version's date is shown instead). Harmless.
- The Supabase local and live databases now differ from the M2 code: the migration must reach the live database **before** the code (done in that order).

## Cost so far

No AI API costs. Free tiers only.
