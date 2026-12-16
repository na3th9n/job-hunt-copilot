# Bring your own AI: why the app doesn't call the Claude API

Decided 2026-12-13 (decision D16 in [[DECISIONS]]). This replaces the original plan, where the app called the Claude API with each user's own API key.

## Summary

- **Old plan:** the app runs the AI itself through the Claude API, paid per use with an API key (roughly $15–40 a month per user).
- **New plan:** each user runs the searching, research and drafting in **their own AI tool** (Claude Desktop, or any other) using a subscription they already pay for. The AI sends its results to the app, and the app stores and shows them.
- **Cost of running the AI on our side:** none. The app makes no AI calls, so it needs no API keys.
- **What you lose:** a button in the app can't start the AI right away (it queues work instead), and results depend on how good each user's AI is.
- **Chrome extension:** on hold (see "The Chrome extension" below).

## Why we changed

1. **Cost.** The Claude API is billed separately from a Claude subscription, per token used. A daily search with good notes would cost roughly $1 a day per user. Nathan doesn't want to pay that when his Claude subscription can already do the same work.
2. **It already works this way.** Today's job search is a Claude scheduled task on Nathan's subscription. The new plan keeps that engine and swaps the Google Sheet for a proper app.
3. **Friends can use any AI.** Each friend uses the AI they already have. No one pays twice, and no one's key ever touches another person's runs.
4. **Less to build and secure.** No encrypted API keys, no cost tracking or budgets, no Gmail connection inside the app (and so no Google security review for friends), no browser extension.

## How it works

```mermaid
flowchart LR
    ai([Your AI<br/>Claude Desktop, ChatGPT, …]) -->|1. reads your profile,<br/>settings and queue| conn
    ai -->|2. searches the web,<br/>reads your Gmail| web[(Job sites,<br/>your inbox)]
    ai -->|3. sends results| conn
    subgraph app [Job Hunt Copilot on Vercel]
      conn[Connector + import link<br/>needs your import key]
      ui[Your views:<br/>Leads, Applications, Outreach]
    end
    conn --> db[(Supabase<br/>your rows only)]
    db --> ui
    you([You]) --> ui
```

1. **The app hands out prompts.** It builds ready-made prompts from each user's profile and search settings: **Job search**, **Outreach** and **Application tracking**. Every prompt carries the hard rules (draft only, never send, facts with sources, never guess names) and the exact format the app accepts.
2. **The user's AI does the work.** It runs on a schedule (for example a Claude Desktop scheduled task each morning) or when the user asks. It searches job sources, researches people and reads the user's inbox, all on the user's own subscription.
3. **Results come back three ways:**
   - **Connector (MCP):** the app offers tools such as "get my queue", "save leads" and "save drafts". Claude Desktop uses them directly, and so can other AIs that support connectors.
   - **Import link:** a web address that any AI or script can send results to.
   - **File upload:** the AI writes a file and the user drops it into the app. This works with any chatbot.
4. **The app does everything that needs no AI:** checks the data, removes duplicates, works out the score from the factors the AI reports (so scoring is the same whichever AI is used), applies upkeep rules (30-day expiry, auto-reject), shows the views and sends the morning digest email.

## Buttons that need the AI

The app can't start someone's AI; only the AI can call the app. So buttons like **Draft outreach** add the lead to a **queue**. The user's AI picks the queue up on its next scheduled run, or when the user says "do my queue". Each lead also gets a **Copy prompt** button for pasting into any AI straight away.

## Safety

- **Import keys:** each user creates a personal key in Settings, which is shown once and stored only in scrambled (hashed) form. It can only read that user's profile and queue and add or update their own rows. Users can revoke it at any time.
- **Each user's data stays separate,** as before: Row Level Security on every table, with tests.
- **The app never sends anything.** The connector has no send tool. A user's AI may have its own send tools (for example a Gmail connector), so every prompt forbids sending, but that part of the risk sits with the user's own setup.
- **No logged-in automation on our side.** If a user's AI browses LinkedIn in their own browser, that happens under their account and their control. Our prompts ask for drafts only.
- **Email:** the user's AI reads their inbox. The app stores only message ids and short summaries, never email bodies.

## Trade-offs we accept

- **Quality varies by AI.** The app checks the format of everything it receives, but it can't check whether the notes are true. Prompts are tuned and tested on Claude first.
- **Not instant.** Queued work waits for the next AI run.
- **The user's computer may need to be on** if they use a desktop scheduled task. Cloud scheduled tasks avoid that.
- **Usage limits:** heavy runs use up some of the user's plan limits.
- **Testing the prompts:** the evaluation set runs locally through Claude Code on Nathan's subscription, not in GitHub CI, because CI would need a paid API key. CI still tests everything that doesn't need an AI.

## The Chrome extension: on hold

The extension (old Milestones 9 and 11) was there to use logged-in sites, paste LinkedIn notes and save pages. Now:

- **Browsing and research:** the user's own AI does this.
- **LinkedIn notes:** use the **Copy draft** and **Open LinkedIn profile** buttons, then paste and send yourself.
- **Saving a job you find:** paste its link into the app's **Paste a job link** box, and the AI fills in the details on its next run.

We may come back to the extension if those manual steps get annoying. Nothing in the new design rules it out.

## Leftovers to clean up

The database already has a few parts the old plan needed: the `gmail_tokens` and `extension_sites` tables, and the token and cost columns on `runs`. They're unused and harmless. Milestone 3 decides whether to remove them, and shows any database change as usual.
