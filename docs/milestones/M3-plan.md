# Milestone 3: Profile, search settings, "Connect your AI" (plan)

**Status:** Built (one-go run, D18). See [[M3-report]].
**Spec refs:** §6.8 (search configs), §9 (profile), D7, D16.

## Review card

- **At the end you can:** edit your profile, create and copy search settings, roll a setting back, and create / revoke an **import key** for your AI.
- **Database:** new `import_keys` table; the old plan's unused leftovers are removed (`gmail_tokens`, `extension_sites`, the token/cost columns on `runs`).
- 🟥 **Decide:** nothing.
- 🟨 **Risk:** the search settings are only stored in this milestone. Your AI starts using them in M4.

---

## What gets built

| # | Piece | Plain English |
|---|---|---|
| 1 | Profile editor | Settings → Profile: school, grad date, work authorization, ranked tracks, strengths, stack, proof points, ranked locations, exclusions, minimum pay, outreach style. |
| 2 | Search settings | Settings → Searches: a simple form (tracks, keywords, seniority, locations, sources, schedule) plus **Advanced** (score weights and band cut-offs, ATS boards to watch, look-back and expiry days, max leads per run, custom instructions). Several searches per user; **Copy** one to start another. |
| 3 | Version history | Every save keeps the old version. **Restore** brings an old version back (as a new save, so nothing is lost). |
| 4 | Connect your AI | Settings → Connect your AI: create a named import key. It's shown **once**, stored only scrambled (hashed), listed by its first few characters with "last used", and can be revoked. |
| 5 | Clean-up | Remove the tables and columns the old "app calls the AI" plan needed. |

## How we'll know it works

**Automated (CI must be green):**

- Search settings: the form's rules (e.g. weights between 0 and 10, at least one source) and defaults for a brand-new user.
- Import keys: a key's scrambled form can't be read back from the browser; one user can't see or revoke another's keys; a revoked key is marked revoked; the plain key is never stored.
- Restoring a version brings back the old settings and keeps the history.
- RLS tests for the new table; the removed tables are gone.
- Browser tests: edit the profile and refresh; create a search, change it, restore the old version; create a key, see it once, revoke it.

**QA checklist (run by Claude now, by Nathan at the end):**

1. [ ] Edit the profile (add a proof point, reorder locations), save, refresh: changes stuck.
2. [ ] Create a search "NYC full-stack", then **Copy** it as "Toronto startups" and change its locations.
3. [ ] Change a weight on the first search, save, then **Restore** the previous version: the weight is back.
4. [ ] Create an import key: it's shown once; after leaving the page only its first characters show.
5. [ ] Revoke it: it shows as revoked. Create a new one.
6. [ ] A second test account can't see the first account's searches or keys.

## Out of scope

Using the settings or keys (M4), dry runs (M4), company watch-list pages (M9).
