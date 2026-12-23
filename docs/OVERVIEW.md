# Overview

A one-page map of Job Hunt Copilot: what the pieces are and how they talk to each other.

Last updated: 2026-12-13 (plan change: bring your own AI, D16)

## The picture

```mermaid
flowchart LR
    you([You in a browser]) -->|Sign in with Google| web
    subgraph Vercel
      web[Web app<br/>Next.js]
    end
    subgraph Supabase
      auth[Auth<br/>Google sign-in]
      db[(Postgres<br/>+ Row Level Security)]
      rt[Realtime]
    end
    subgraph Trigger.dev
      jobs[Background jobs<br/>e.g. Test run]
    end
    web -->|as you, RLS applies| db
    web -->|start a job| jobs
    jobs -->|write progress| db
    db -->|changes| rt -->|live updates| web
    web --- auth
```

## The pieces in plain English

| Piece | What it does | Where it lives |
|---|---|---|
| Web app | The pages you click: Today, Leads, Applications, Inbox, Outreach, Companies (one page per company, watch-list), Runs, Import, Settings (profile, searches with version history, Connect your AI, Your data: export / delete), Welcome (new-user setup) and Admin (allow-list, admins only). Plain look (D14), built with shadcn/ui and TanStack Table. | `apps/web`, hosted on Vercel |
| Sheet importer | Reads the CSV exports of your Google Sheet, shows a preview, and saves the rows as you (so the security rules apply). Each row has a "dedupe key", so importing twice adds nothing. | `packages/core/src/import` |
| Sign-in | Google sign-in through Supabase. You get in only if your email is on the **allow-list**. | Supabase Auth + `allow_list` table |
| Database | All your data. Every row has an owner, and **Row Level Security** means the database itself refuses to show one person's rows to another. Diagrams: [[DATABASE]]. | Supabase Postgres; schema in `packages/db` |
| Background jobs | Long work runs here, not in the web app, so it can take minutes and retry. Since D16 the AI work happens in your own AI tool, so this may only be used for fetching job lists that need no AI (O3). | Trigger.dev; jobs in `apps/web/src/trigger` |
| Live updates | When a job writes progress, the Runs page updates by itself. | Supabase Realtime |
| Shared logic | Code used by the web app and jobs. | `packages/core`, `packages/shared` |

## How a "Test run" works

1. You press **Test run** on the Runs page.
2. The web app creates a `runs` row (as you, so RLS checks it's yours) and asks Trigger.dev to start the `test-run` job.
3. The job walks through 4 pretend steps, writing progress to the row after each one.
4. Supabase Realtime pushes each change to your browser, so the steps tick off live.
5. The run ends as **succeeded**, or **failed** with the error saved.

Runs that come from your AI (Milestone 4 onward) use the same `runs` row and live updates: each batch of results your AI sends updates the run, and the Runs page ticks along.

## Where the AI fits (from Milestone 4)

The app makes no AI calls. Your own AI (for example a Claude Desktop scheduled task) runs the app's prompts, then sends results back through the app's connector, an import link or a file upload, using your personal import key. The app checks them, removes duplicates, works out the scores and shows them. Full picture and reasons: [[AI-APPROACH]].

## How a page loads quickly

1. The page's frame (sidebar, title, a grey outline of the table) is **pre-built** and appears the moment you click (Next.js Cache Components, D15).
2. The server checks your login token **itself** (it's digitally signed, so no trip to Supabase), then asks the database one question: "allowed, and admin?"
3. Your data streams in and replaces the outline.

## How your data is protected

- **Row Level Security** on every table. Tests create two users and prove neither can read, change or delete the other's rows, in every table.
- **Allow-list:** a signed-in Google account that isn't on the list can't read anything, even rows it somehow owns.
- **Server-only data** (for example import keys, stored only in hashed form) has no browser access at all.
- **The connector and import link** run every query as the key's owner under the same Row Level Security, and a key stops working once revoked or once its owner leaves the allow-list.
- **Your data is yours (M9):** Settings → Your data downloads everything as JSON, or deletes the account and every row (a test proves nothing is left). The Admin page shows emails, dates and counts only, never anyone's leads or notes. Companies you add to your watch-list are visible only to you.
- **Public repo, no secrets:** a secret scanner (gitleaks) runs before every commit and in CI. `.env.local` and `docs/private/` are never committed.

## Repo layout

| Folder | Contents |
|---|---|
| `apps/web` | Next.js app, Trigger.dev jobs, Playwright tests |
| `packages/db` | Drizzle schema, migrations (incl. RLS), RLS tests |
| `packages/core` | Pipeline logic: the test-run job, the Sheet importer |
| `packages/shared` | Zod schemas and types shared everywhere |
| `supabase/` | Config for the local Supabase used in tests |
| `docs/` | Spec, roadmap, decisions, milestone plans and reports |
