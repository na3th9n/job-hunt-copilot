# Database

How the data is organised: which tables exist, what each one holds, and how they connect.

Last updated: 2026-12-23 (Milestone 10: three game tables). Source of truth: `packages/db/src/schema.ts`.

## The diagrams

The tables fall into a few areas, so there's one small diagram per area. Each box is a table with a few of its main columns, and lines show how rows point at each other.

How to read them:

- `||--o{` means "one … has many …". `|o--o{` means the link is optional (for example, an application doesn't have to come from a lead).
- `PK` is the row's unique id. `FK` is a column that points at a row in another table.
- **Almost every table also has a `user_id`** pointing at your sign-in account. It's left off the lines to keep them readable; the next section explains it.

### 1. Jobs: leads and applications

```mermaid
erDiagram
    COMPANIES ||--o{ LEADS : "posts"
    COMPANIES ||--o{ APPLICATIONS : "receives"
    LEADS |o--o{ APPLICATIONS : "becomes"
    APPLICATION_STATUSES ||--o{ APPLICATIONS : "status of"
    APPLICATIONS ||--o{ APPLICATION_EVENTS : "timeline"
    COMPANIES ||--o{ USER_COMPANY_PREFS : "your tweaks"

    COMPANIES {
        uuid id PK
        text name
        text domain
        enum ats_type "greenhouse, ashby, lever..."
        bool is_yc
        bool is_defense
        bool added_by_user "M9: only its watchers can see it"
    }
    USER_COMPANY_PREFS {
        uuid company_id PK
        int tier_override
        bool excluded
    }
    LEADS {
        uuid id PK
        uuid company_id FK
        text role_title
        enum source "simplify, yc, ats, web, import..."
        enum status "not_applied, applied, skipped..."
        numeric score
        int priority_band "1, 2 or 3"
        jsonb notes "what, size, outreach, caveats"
        text notes_raw "original notes text (M2)"
        text dedupe_key "company + role + location"
    }
    APPLICATIONS {
        uuid id PK
        uuid lead_id FK "optional"
        text position
        date date_applied
        text status FK
        text dedupe_key "company + position + date (M2)"
    }
    APPLICATION_STATUSES {
        text key PK "applied, oa, interview..."
        text label
        bool is_terminal
    }
    APPLICATION_EVENTS {
        uuid id PK
        uuid application_id FK
        enum type "confirmation, rejection, oa..."
        text gmail_message_id
        text summary "never the email body"
    }
```

### 2. Outreach: people and messages

```mermaid
erDiagram
    COMPANIES ||--o{ CONTACTS : "employs"
    CONTACTS ||--o{ OUTREACH : "messaged by"
    LEADS |o--o{ OUTREACH : "about"
    APPLICATIONS |o--o{ OUTREACH : "about"

    COMPANIES {
        uuid id PK
        text name
    }
    CONTACTS {
        uuid id PK
        uuid company_id FK
        text company_name "as written (M2)"
        text name
        enum contact_type "founder, engineer, alum..."
        text linkedin_url
        text dedupe_key "company + name (M2)"
    }
    OUTREACH {
        uuid id PK
        uuid contact_id FK
        uuid lead_id FK "optional"
        uuid application_id FK "optional"
        text role_title "role it's about (M2)"
        enum channel "linkedin, email..."
        enum status "drafted, sent, replied..."
        date follow_up_due
        text dedupe_key "company + name + channel + role (M2)"
    }
    LEADS {
        uuid id PK
        text role_title
    }
    APPLICATIONS {
        uuid id PK
        text position
    }
```

An outreach row with no lead and no application is **networking**: reaching out to someone without a specific job in mind.

### 3. Searches and background runs

```mermaid
erDiagram
    SEARCH_CONFIGS ||--o{ SEARCH_CONFIG_VERSIONS : "history"
    RUNS ||--o{ FILTERED_OUT : "skipped roles"

    SEARCH_CONFIGS {
        uuid id PK
        text name
        jsonb settings "roles, locations, sources..."
        int version
    }
    SEARCH_CONFIG_VERSIONS {
        uuid id PK
        uuid search_config_id FK
        int version
        jsonb settings "name + settings at that save, for Restore"
    }
    RUNS {
        uuid id PK
        enum type "daily, manual, test..."
        enum status "queued, running, succeeded..."
        jsonb steps "live progress"
    }
    FILTERED_OUT {
        uuid id PK
        uuid run_id FK
        text role
        text reason "why it was skipped"
    }
    SOURCE_CURSORS {
        text source PK
        jsonb cursor "where the last scan stopped"
    }
```

### 4. Connector work (added in Milestone 4)

The connector (D16) needed a few new tables and columns. Milestones 4 to 9 fill them in over time; Milestone 4 uses the lead and run columns and the filtered-out log.

```mermaid
erDiagram
    SEARCH_CONFIGS ||--o{ RUNS : "started for"
    SEARCH_CONFIGS ||--o{ LEADS : "found by"
    RUNS ||--o{ LEADS : "added"
    LEADS |o--o{ QUEUE_ITEMS : "work queued for"

    LEADS {
        uuid id PK
        uuid run_id "NEW: the run that added it"
        uuid search_config_id "NEW"
        text why "NEW: one line on the fit"
        jsonb score_factors "NEW: the 0-1 values the AI gave"
        timestamptz verified_live_at "NEW: last checked live"
    }
    RUNS {
        uuid id PK
        text channel "NEW: connector, link or upload"
        jsonb counts "NEW: leads added, duplicates..."
        timestamptz last_activity_at "NEW"
    }
    QUEUE_ITEMS {
        uuid id PK
        enum kind "job_link, outreach, research_company"
        enum status "open, claimed, done, failed"
        jsonb payload
        uuid lead_id FK
    }
    POSTINGS {
        uuid id PK
        text source "simplify, greenhouse..."
        text external_id
        text url
        enum status "new, handed out, judged"
    }
    NOTIFICATIONS {
        uuid id PK
        text kind
        text title
        text dedupe_key
        timestamptz read_at
    }
    INBOX_ITEMS {
        uuid id PK
        text gmail_message_id "an id and a summary, never the email"
        text summary
    }
    COMPANY_ALIASES {
        uuid id PK
        text alias
        text canonical "e.g. Twitch to Amazon"
    }
```

New tables: `queue_items` (links you paste, outreach to draft), `postings` (what the app's own fetch of SimplifyJobs and company job boards found), `notifications`, `inbox_items` (emails that need you, stored as a message id and a short summary only), `company_aliases`. Also new: columns on `leads`, `runs`, `contacts` and `outreach`, and a rule that stops the same email being recorded twice.

### 5. Office Tower game (added in Milestone 10)

Cosmetic only: coins and items never unlock anything in the real app. `game_rewards` has one row per real action that paid out, and its unique key stops the same action paying twice.

```mermaid
erDiagram
    USERS ||--|| game_profile : has
    USERS ||--o{ game_runs : plays
    game_runs ||--o{ game_rewards : "paid out by"
    game_profile {
        uuid user_id PK
        int coins
        int xp
        int level
        text suit
        jsonb owned
        jsonb desk
        bool calm_mode
        bool sound_on
    }
    game_runs {
        uuid id PK
        text state "active, won, clocked_out, quit"
        smallint floor
        int enemy_hp
        int morale
        smallint energy
        numeric combo
        jsonb warm "companies reached out to"
        int coins_earned
        int version
    }
    game_rewards {
        uuid id PK
        uuid run_id FK
        text action_key "unique per user, like apply:lead-id"
        text kind "apply, outreach, followup"
        int damage
        int coins
        int xp
    }
```

### Your account and settings

These hang directly off your sign-in account and don't link to other tables:

| Table | What it holds |
|---|---|
| `profiles` | Your school, grad date, ranked locations, strengths, proof points, scoring weights. One per user. |
| `tracks` | Your ranked role tracks (e.g. Full-stack, Backend). |
| `import_keys` | Keys your own AI uses to send results to the app (D16). Holds only a name, the first 12 characters and a scrambled (SHA-256) copy of each key, plus when it was last used or revoked. The real key is shown once and never stored. |
| `allow_list` | Who may use the app. Matched by **email**, not by id, because you add someone before they have an account. |

## Who can see what

| Kind | Tables | Rule |
|---|---|---|
| 🔒 **Yours only** | profiles, tracks, leads, applications, application_events, contacts, outreach, runs, filtered_out, search_configs, search_config_versions, source_cursors, user_company_prefs, game_profile, game_runs, game_rewards | You see and change only rows with your `user_id`, and only if you're on the allow-list. Tested on every table. |
| 🌐 **Shared, read-only** | companies, application_statuses | Every allowed user can read them; only the server writes them. A company is looked up once and shared, so each user doesn't re-research the same company. Exception (M9): a company a user added by watching it (`added_by_user`) is readable only by users who watch it, and is removed when nobody watches it any more. |
| 🗝️ **Yours, partly hidden** | import_keys | You can see your keys' names, first characters and dates, never the scrambled copy. Keys are created and revoked only through two database functions, never edited directly. |
| 🚪 **Access list** | allow_list | You can see your own entry (to know if you're admin). Only the owner adds people. |

`USERS` lives in Supabase's own sign-in system, not in our tables. Every "yours only" table points at it.

## Design choices worth knowing

- **Every table carries `user_id`, even "child" tables** like application_events. The security rule is then the same simple check everywhere: "is this row yours?"
- **A row can't point at someone else's row.** For example, an application's `lead_id` must be one of *your* leads: the database checks the lead id and the user id together.
- **Leads and applications are separate.** A lead is a job you *might* apply to. An application is one you *did*. An application may come from a lead, or be added directly (for example, found in your Gmail).
- **Statuses are data, not code** (decision D6). Application statuses live in their own table, so adding one, like "Take-home", doesn't need a code change.
- **Nothing private is stored in full.** Email events keep only the Gmail message id and a short summary, never the email itself.
- **Duplicates are blocked.** Leads, applications, contacts and outreach each have a `dedupe_key` (for a lead: company + role + location), and the database refuses a second row with the same key for the same user. That's why importing your Sheet twice adds nothing. Rows created without a key (later, from Gmail) are allowed.
- **Companies are stored by name for now.** Imported rows keep the company name as written (`company_name`). Linking them to the shared `companies` table comes with the lead pipeline (Milestone 4).
