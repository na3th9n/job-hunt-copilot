# Job Hunt Copilot

A multi-user web app for new-grad software job seekers. On a schedule, it finds new job leads, scores them against your profile, tracks your applications from your Gmail inbox, and drafts outreach messages. It never applies, sends an email or sends a message for you: it drafts, and you send.

**Status:** early development. See [docs/ROADMAP.md](docs/ROADMAP.md) for the plan and [docs/job-hunt-app-spec.md](docs/job-hunt-app-spec.md) for the full spec.

## Principles

- **You stay in control:** nothing is sent or submitted automatically.
- **Bring your own key:** each user uses their own LLM API key, never anyone else's.
- **Your data is yours:** each user's data is isolated with Postgres Row Level Security, and users can export or delete everything.
- **No logins on the server:** anything that needs a site login (like LinkedIn) runs in your own browser through a companion Chrome extension.

## Stack

TypeScript, Next.js, Supabase (Postgres + auth), Drizzle, Trigger.dev, Vercel AI SDK (Claude), WXT Chrome extension.

## Running it locally

Needs Node 22+, pnpm, Docker (e.g. OrbStack) and [gitleaks](https://github.com/gitleaks/gitleaks).

```bash
pnpm install            # also turns on the pre-commit secret scan
cp .env.example .env.local   # then fill in your own keys
pnpm db:start           # local Supabase in Docker
pnpm --filter @jhc/web dev
```

Tests: `pnpm test` (unit), `pnpm test:db` (RLS + jobs, needs `pnpm db:start`), `pnpm test:e2e` (Playwright), `pnpm test:secrets`.

## License

[MIT](LICENSE)
