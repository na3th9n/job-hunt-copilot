# Milestone 8: Outreach workspace + queue (report)

**Dates:** 2026-12-21 → 2026-12-22
**Status:** Done. Pushed 2026-12-22 (e4c5ae6), CI green. Signed off by Claude (D21). Not deployed yet.

## Review card (Nathan: read only this part)

- **You can now:** click **Draft outreach** on a lead to queue it for your AI, or **Copy prompt** to paste an outreach prompt for just that lead into any AI.
- **Your AI** finds people on public pages only (YC pages, team pages, public LinkedIn links). It saves each person with the page where it found them, then drafts a LinkedIn note (300 characters max), an after-accept message and, if there's a public email, a cold email. It never sends anything. The Daily run now does queued outreach too.
- **New Outreach page:** the queue (queued / in progress / done / failed), people grouped by company with a source link, **Confirm contact**, **Open LinkedIn profile**, and drafts with **Copy draft** (you can edit the note; a live count shows x / 300). **I sent it** records today's date and a follow-up date 5 business days later. The status menu covers replied, follow-up due and closed. Your imported outreach rows show up here too.
- **Networking:** type a company on the Outreach page to have your AI find people worth knowing there, even with no open role.
- 🟥 **Decide:** nothing.
- 🟨 **Risks:** "Copy prompt" may not copy in Safari (fine in Chrome). The TN-eligible reminder only appears when your work authorization mentions TN.
- **Tests:** 19 outreach unit, 19 outreach database, 1 new browser test (plus smoke, 8/8 in the browser), all passing. Code review: no must-fix findings.
- **Files worth a look:** `packages/core/src/prompts/outreach.ts` (the prompt), `packages/core/src/connector/tools/outreach.ts` (what your AI can save), `apps/web/src/app/(app)/outreach/outreach-view.tsx` (the page). Anything under `test/` or `e2e/` is tests.

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| Lead panel buttons (`leads/outreach-button.tsx`, `outreach-actions.ts`) | **Draft outreach** adds a queue item of kind `outreach`. If one is already open or in progress for that lead it refuses and shows the state. **Copy prompt** copies the single-lead prompt. |
| Connector tools (`connector/tools/outreach.ts`) | `get_outreach_context` (lead facts, company info, known contacts and their outreach, proof points, style, size strategy, TN flag, limits). `save_contacts` (batch; `sourceUrl` required; dedupes on normalized company + name, the same key the Sheet importer uses; found contacts start unconfirmed with `source = 'ai'`). `save_outreach_drafts` (batch; note ≤ 300 with the length in the error, after-accept ≤ 1000, subject ≤ 150, body ≤ 3000; status is always `drafted`; never overwrites a draft the user edited or sent). |
| Prompts (`prompts/outreach.ts`) | **Outreach** (queue kinds outreach + research_company), **Networking** (research_company only), a single-lead builder, and `outreachHowTo` used by the Daily run's Part C. All include HARD_RULES, "never send", "never save a Gmail draft unless the user asks", "never guess a name". |
| Outreach page (`app/(app)/outreach/`) | Queue panel with Cancel, Copy Outreach / Networking prompt, a networking company box; filters (to send, follow-up due, sent, replied, closed, needs confirming); contacts by company; drafts with Copy; status, dates and notes. |
| TN reminder | On when work authorization mentions "TN". `profiles.outreach_strategy.tnReminder` (true or false) overrides it. There's no UI switch yet. |
| Follow-up gap | 5 business days, or `outreach_strategy.followUpBusinessDays` (1–30). Follow-up reminders in the digest already come from M7's `follow_up_due` notifications. |

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| `core/test/unit/outreach.test.ts` (19) | Prompts contain the hard rules, "never send" and the 300 limit; TN reminder only when configured; draft limits; no status field; source link required; outreach tool names have no send/post/apply; business days; the Daily run includes the outreach steps | ✅ |
| `core/test/db/outreach.db.test.ts` (19) | A contact without a source is rejected; a note over 300 is rejected; dedupe (including against Sheet imports); user edits and sent drafts are never overwritten; queue items are handed out once; isolation between users; company-name variants match; TN setting | ✅ |
| All core unit tests + `connector-core.db.test.ts` | Nothing else broke | ✅ |
| `apps/web/e2e/m8.spec.ts` + smoke (clean copy of HEAD + M8 files) | Queue a lead → AI POSTs contacts and drafts via `/api/import` → page shows them → confirm → Copy draft (clipboard checked) → I sent it → follow-up date appears and survives a reload | ✅ |

No evaluation set: the app makes no AI calls, and the prompt's behaviour is checked by the tests above.

### My own checks

Screenshot from the browser test: `apps/web/test-results/m8-outreach.png` on the clean copy (one page, per D22).

### Code review

| Finding | Severity | Outcome |
|---|---|---|
| Queue / networking / daily prompts ignored the `tnReminder` setting | 🟨 | Fixed: `PromptProfile.tnReminder`, filled in by both prompt loaders; test added |
| A re-run could overwrite a note the user edited | 🟨 | Fixed: editing marks the row "Ready to send", and the AI only rewrites `drafted` rows; test added |
| "Acme, Inc." didn't find contacts saved as "Acme" | 🟨 | Fixed: matching ignores Inc/LLC/Ltd etc.; test added |
| D20 says "confirm before drafting", but the code drafts first | 🟨 | D20 reworded: confirm before sending, and the page warns |
| `followUpBusinessDays` not range-checked in the context | ⬜ | Fixed (same 1–30 rule as the app) |
| Odd status menu edge cases (follow-up due with no sent date) | ⬜ | Left: the user picks it on purpose |
| Two tabs could queue the same lead twice | ⬜ | Left: harmless (the AI handles both; the second does nothing new) |
| Copy after a server round trip may fail in Safari | ⬜ | Left: an error message shows; listed as a risk |

## QA checklist (run by Claude, D21)

- [x] Queue a lead; a second click is refused (browser test).
- [x] AI saves contacts + drafts via the import link; a contact without a source is refused (browser + DB tests).
- [x] Outreach page shows the queue, the contact with its source link, LinkedIn button, unconfirmed warning and x / 300 count (browser test).
- [x] Copy draft puts the note on the clipboard; I sent it sets a sent date and a follow-up date (browser test).
- 🟨 Only Nathan: run the Outreach prompt in Claude Desktop on 3 real leads and check the contacts look right.

## Database changes

No database changes (M8 uses the columns added in `0005_m4_m9.sql`).

## Decisions made

- D20 wording updated: the AI may draft right away; the user confirms each found contact before sending.

## Left for later

- A Settings switch for the TN reminder and the follow-up gap (today they're only stored settings).
