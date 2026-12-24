# Milestone 11: Public demo (report)

**Dates:** 2026-12-23
**Status:** ✅ Done. Pushed and deployed 2026-12-24, CI green, signed off by Claude (D21).

## Review card (Nathan: read only this part)

- **You can now:** open `/demo` without signing in and try every page (except the game and Admin) with invented data. It has a "How it works" page, a banner back to sign-in, and `/login` has "Try the demo".
- **Try it:** `pnpm --filter @jhc/web dev:local`, then open `/demo` on the address it prints.
- **Live:** https://job-hunt-copilot-theta.vercel.app/demo
- 🟨 **Risks:** to share views with the demo, most app pages changed how they call actions (same behaviour, tests pass). In the demo, results-file upload and "delete my data" say they're off, and Gmail links are disabled.
- **Tests:** 181 unit and 42 browser tests pass. Database tests: 287 of 289; the 2 failures come from Milestone 10 game tables left in this Mac's local database (this milestone changes no tables). GitHub CI passed (including all 42 browser tests). Code review: no must-fix findings.
- **Files worth a look:** `apps/web/src/proxy.ts` (what's public), `apps/web/src/components/app-env.tsx` (real vs demo actions), `apps/web/src/app/demo/_lib/actions.ts` (demo behaviour), `apps/web/src/app/demo/_lib/seed.ts` (made-up data).

---

*Everything below is reference, mainly for future sessions.*

## What was built

| Piece | What it does |
|---|---|
| `components/app-env.tsx`, `real-app-env.tsx` | Views get actions and link prefix from context. A view must never import a server action directly. |
| `app/demo/` | Frame and banner, "How it works", one page per app page, in-memory state and actions. |
| `proxy.ts` | Exactly `/demo` and `/demo/...` are public, read-only (GET/HEAD), and never touch Supabase. |
| `companies/[name]/company-view.tsx`, `runs/runs-view.tsx` | Split from their server / live-update code so the demo can reuse them. |

Left out of the demo: Admin, the game, Welcome, and Runs → Shadow mode.

## How it was tested

| Test suite | What it proves | Result |
|---|---|---|
| `e2e/m11.spec.ts` | Signed out: every demo page opens and main actions work; nothing reaches Supabase, an API route or a server action; real pages still redirect; writes under `/demo` are refused. | ✅ |
| `components/app-env.test.ts` | Nothing the demo loads is a server action, server helper or Supabase client. | ✅ |
| All other tests | The real app behaves as before. | ✅ |

**My own checks:** one screenshot each of "How it works" and Leads on a production build.

**Two older-test fixes** (`e2e/m2.spec.ts`): it relied on an undefined order between two tied leads, and it could mistake a status lookup for the skip being saved.

### Code review

No 🟥 findings.

| Finding | Severity | Outcome |
|---|---|---|
| A demo page already visited didn't show changes made elsewhere | 🟨 | Fixed; the browser test now visits the page first |
| Two made-up runs would show as overdue | 🟨 | Fixed |
| Company page dates could differ between server and browser | 🟨 | Fixed (fixed date format) |
| Image-like paths under `/demo` skipped the read-only check | ⬜ | Fixed |
| The import guard test missed `import()` | ⬜ | Fixed |

## Database changes

No database changes.

## Decisions made

D25 in [[DECISIONS]].

## Fix after sign-off (2026-12-24)

- Pages you go back to (sidebar or browser Back) now show current data. Profile, welcome and company-preference forms update the fields you haven't typed in.
- Reviewed by the code-reviewer agent: no 🟥. Its two 🟨 findings were fixed with tests; those two fixes weren't re-reviewed.
- ⬜ The Runs list could briefly show an older status, and the demo still drops unsaved text if its data changes while you're away.

## Known issues and risks

- The reviewer thinks the real app may share the first finding (a page you already visited showing old data until reloaded). Not checked; it would predate this milestone.
- The demo's made-up data is a second place to update when a page gains a field (the type check catches missing fields).
