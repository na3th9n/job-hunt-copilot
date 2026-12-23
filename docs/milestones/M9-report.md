# Milestone 9: Friends-ready + networking + company pages (report)

**Dates:** 2026-12-21 → 2026-12-22
**Status:** Done. Pushed and deployed 2026-12-22 together with M8, CI green (3/3 jobs). Migration 0006 applied to the live database. Signed off by Claude (D21).

## Review card (Nathan: read only this part)

- **You can now:** invite a friend on the new **Admin** page (click "Admin" under your name). It shows the allow-list and each user's sign-in, last run and row counts. It never shows their leads or notes.
- **A new friend** sees a "Finish setting up" banner, then a 3-step **Welcome**: roles and locations, a first search made for them, then **Connect your AI**. That page now also has steps for **ChatGPT / Gemini**, which hand results back as a file.
- **Companies:** one page per company (its leads, applications with timeline, contacts, outreach), a watch-list, your tier / notes / location exemption, "Add job board", and **Network at this company**, which uses M8's networking queue.
- **Settings → Your data:** download everything as JSON, or delete your account and every row.
- **Security review:** done (below). One gap fixed: companies you watch are now visible only to you.
- 🟥 **Decide:** nothing. **Next step:** invite one friend (roadmap QA).
- 🟨 **Risks:** ChatGPT/Gemini go through the file upload (no connector without a sign-in flow). Deleting your data keeps your email on the allow-list, by design.
- **Tests:** all green: 179 unit, 289 database, 35 browser (5 new). Code review: no must-fix findings.
- **Files worth a look:** `apps/web/src/app/(app)/companies/[name]/page.tsx` (company page), `apps/web/src/app/(app)/welcome/welcome-view.tsx` (onboarding), `apps/web/src/app/(app)/settings/data/actions.ts` (delete), `packages/db/migrations/0006_m9_company_privacy.sql`.

---

*Everything below is reference, mainly for future sessions.*

## What was built

An earlier session had started M9 but left it unfinished and uncommitted (admin, welcome, companies, export/delete). This session reviewed that work, kept it, and added the rest.

| Piece | What it does |
|---|---|
| Admin (`(app)/admin/`) | Admins only. Everyone else gets "not found". Add or remove allow-list emails, toggle admin. You can't remove yourself or drop your own admin rights. The server's admin client is created only after the admin check, and it reads emails, dates and counts only. |
| Welcome (`(app)/welcome/`) + banner in `(app)/layout.tsx` | Shows until the user has a profile. Three steps: profile basics (roles and locations required), `newSearch` defaults built from them, then Connect your AI. |
| ChatGPT / Gemini steps (`settings/ai/setup-steps.tsx`) | Paste a prompt, ask for the `{ "calls": [...] }` file, upload it on the Import page. |
| Companies (`(app)/companies/`) | Groups leads, applications, contacts, outreach and preferences by a normalized company key ("Acme, Inc." = "acme"). Watch-list = a `user_company_prefs` row. **Network at this company** queues a `research_company` item, the same one M8's Outreach page creates, and refuses a duplicate. **Add job board** saves a new search version. |
| Export (`api/export/`) | Runs as the user (RLS). Covers every user-owned table plus import keys without their hash. |
| Delete (`settings/data/`) | Type "delete my data" → `auth.admin.deleteUser` → every table cascades → signed out → login shows "deleted". |
| Build fix | `companies/[name]` is the first dynamic URL in the app. With Cache Components the sidebar needed one sample param (`generateStaticParams`) to build. |
| `.gitignore` | `.next-*/`, so the parallel sessions' build folders (which hold local preview keys) can't be committed. |

## Security review

| Area | Checked | Result |
|---|---|---|
| Sign-in | Proxy sends signed-out visitors to /login. Only `/api/mcp`, `/api/import` and `/api/cron` are public, and each checks a key or the cron secret. Every page and action calls `getCurrentUser()`, which checks the token and the allow-list. | ✅ |
| RLS | The RLS suite ran again on all 18 user-owned tables: two users, read / update / delete / move, outsider, anon. Every public table has RLS and is classified. | ✅ |
| Import keys | Stored as SHA-256 only, shown once. `verify_import_key` refuses revoked keys and keys whose owner left the allow-list or isn't confirmed. The connector runs every query as the key's owner under RLS (`connector/db.ts`), not as admin. | ✅ |
| Admin client (bypasses RLS) | Used only in admin (after the admin check), delete (the user's own id) and companies (shared `companies` rows by a checked name). | ✅ |
| Shared `companies` table | **Gap found:** watching a company created a row every user could read, which leaked watch-lists. **Fixed** with migration 0006: user-added rows are visible only to their watchers and are removed when nobody watches them. | ✅ fixed |
| Secrets / personal data | gitleaks found no leaks across all 40 commits. No personal emails in tracked files. Hits on disk are only in git-ignored `.env.local` and build folders. `.next-*/` is now ignored. | ✅ |
| Hard rules | No send or apply tool, no AI SDK. The new steps repeat "never send". | ✅ |

## How it was tested

### Automated tests

| Test suite | What it proves | Result |
|---|---|---|
| `db/test/db/rls.test.ts` (re-run) | Isolation on every user-owned table | ✅ |
| `db/test/db/delete-user.test.ts` (new, 9) | Every table with a `user_id` is known. Every foreign key to auth.users cascades. After a delete, every table has zero of A's rows and B's counts are unchanged. A's private company is gone. Watch-list companies are hidden from other users. The unwatch cleanup keeps a company someone else still watches. | ✅ |
| `db/test/unit/export-tables.test.ts` (new, 2) | Export covers exactly the user-owned tables and never the key hash | ✅ |
| `web/.../companies/group.test.ts` | Company grouping and name variants | ✅ |
| `web/e2e/m9.spec.ts` (new, 5) | **Onboarding e2e for a brand-new user** (banner → Welcome → profile → search → Connect your AI incl. ChatGPT steps). Watch a company and network there (queue item). Export returns only own rows, no hashes. Delete removes the account and every row. A non-admin gets "not found" on /admin, and an admin invites a friend. | ✅ |
| Everything else (unit, DB, browser M2–M8, secret-scan test) | Nothing broke. One M2 browser test reloaded before the Skip save had finished and now waits for it. | ✅ |

No evaluation set: the app makes no AI calls.

### My own checks

One screenshot of the company page, from the browser test (`apps/web/test-results/m9-company.png` on the clean copy). It shows the header, the four sections, Actions (watching, networking queued) and Your settings.

### Code review

| Finding | Severity | Outcome |
|---|---|---|
| No test that a non-admin calling the admin actions directly is refused | 🟨 | Left: the check is one line (`requireAdmin`) before any admin client. Server actions are hard to call outside the app. |
| Unwatch cleanup only tested through account delete | 🟨 | Fixed: 2 DB tests added (still watched by someone → kept; last watcher → removed; shared → kept) |
| Rare race: a company deleted by another user's unwatch while you watch it | ⬜ | Left: shows "Couldn't add", and a retry works |
| Watching "Acme" when the shared row is "Acme, Inc." makes a separate row | ⬜ | Left: cosmetic. Pages match by company key. |
| Second watcher sees the first watcher's spelling | ⬜ | Left: negligible |
| Other devices keep a token until it expires after delete | ⬜ | Left: RLS returns nothing and writes fail |

## QA checklist (run by Claude, D21)

- [x] New user: banner → Welcome → profile → first search → Connect your AI (browser test)
- [x] Watch a company, network there, and the queue item appears (browser test)
- [x] Export downloads only own rows (browser test)
- [x] Delete leaves nothing behind (browser + DB tests)
- [x] Admin page hidden from non-admins; inviting a friend works (browser test)
- 🟨 Only Nathan: invite **one** real friend with their Google account, watch them onboard with their own AI, then check neither of you sees the other's data (the roadmap's friend trial).

## Database changes

```mermaid
erDiagram
    COMPANIES ||--o{ USER_COMPANY_PREFS : "watched by"
    COMPANIES {
        uuid id PK
        text name
        bool added_by_user "new: only its watchers can see it"
    }
    USER_COMPANY_PREFS {
        uuid user_id PK
        uuid company_id PK
    }
```

- **New column `companies.added_by_user`** (default false): true when a user created the row by watching a company.
- **Changed read rule on `companies`:** user-added rows are readable only by users who watch them. Shared rows are readable by everyone allowed, as before.
- **New trigger on `user_company_prefs`:** when the last watcher of a user-added company stops watching (or deletes their account), the company row is deleted too. Why: one user's watch-list never shows up for anyone else, and "delete my data" leaves nothing behind.

## Decisions made

None new.

## Known issues and risks

- Leads quick actions (Skip / Hold) update the list before the save finishes (since M2). Reloading in that moment can lose the change. Rare in real use.
- ChatGPT and Gemini have no connector: custom connectors there need a sign-in flow (OAuth) the app doesn't have. They use the file upload.
- The "deleted" message and the setup banner are only checked in the browser tests, not with a real Google account.

## Notes for the next milestone

M9 is the last planned milestone. Ideas: OAuth for the connector (would unlock Claude's "Add custom connector" and ChatGPT), and a Settings switch for the TN reminder and follow-up gap (from M8).
