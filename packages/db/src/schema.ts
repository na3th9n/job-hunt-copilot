/**
 * Database schema for Job Hunt Copilot (spec §5).
 *
 * Conventions:
 * - Every user-owned table has `user_id` (references auth.users) and Row Level
 *   Security. The RLS policies live in migrations/0001_rls.sql, and the test
 *   suite fails if any table in `public` has RLS switched off.
 * - Child tables also carry `user_id`, plus a composite foreign key
 *   (parent_id, user_id), so a row can never point at another user's row.
 * - Tracks and application statuses are data, not enums (decision D6).
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

const id = () => uuid("id").primaryKey().defaultRandom();
const userId = () =>
  uuid("user_id")
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------- Enums (system concepts that code branches on) ----------

export const atsType = pgEnum("ats_type", ["greenhouse", "ashby", "lever", "workday", "other"]);
export const leadSource = pgEnum("lead_source", [
  "simplify",
  "yc",
  "csjobs",
  "ats",
  "web",
  "extension",
  "manual",
  "import",
]);
export const leadStatus = pgEnum("lead_status", [
  "not_applied",
  "applied",
  "skipped",
  "closed",
  "expired",
  "pending",
]);
export const remoteType = pgEnum("remote_type", ["onsite", "hybrid", "remote", "unknown"]);
export const applicationEventType = pgEnum("application_event_type", [
  "confirmation",
  "rejection",
  "oa",
  "interview",
  "offer",
  "auto_rejected",
  "manual",
]);
export const contactType = pgEnum("contact_type", [
  "founder",
  "engineer",
  "alum_engineer",
  "hiring_manager",
  "recruiter",
  "friend",
  "other",
]);
export const outreachChannel = pgEnum("outreach_channel", ["linkedin", "email", "event", "intro"]);
export const outreachStatus = pgEnum("outreach_status", [
  "to_find",
  "drafted",
  "ready_to_send",
  "sent",
  "replied",
  "follow_up_due",
  "closed",
]);
export const runType = pgEnum("run_type", ["daily", "manual", "outreach", "test", "job_search", "tracking", "fetch"]);
/** Work the app hands to the user's AI (D16): pasted job links, outreach requests, company research. */
export const queueKind = pgEnum("queue_kind", ["job_link", "outreach", "research_company"]);
export const queueStatus = pgEnum("queue_status", ["open", "claimed", "done", "failed", "cancelled"]);
/** Postings the app fetched itself (D19), waiting for the user's AI to judge. */
export const postingStatus = pgEnum("posting_status", ["new", "handed_out", "judged"]);
export const runStatus = pgEnum("run_status", ["queued", "running", "succeeded", "failed", "cancelled"]);

// ---------- Access ----------

/** Who may use the app. Checked by public.is_allowed() in every RLS policy. */
export const allowList = pgTable("allow_list", {
  email: text("email").primaryKey(), // stored lower-case
  isAdmin: boolean("is_admin").notNull().default(false),
  note: text("note"),
  createdAt: createdAt(),
});

// ---------- Lookup data (D6: stored as data) ----------

/** Global list of application statuses. Readable by everyone, written by migrations/admin. */
export const applicationStatuses = pgTable("application_statuses", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  sortOrder: smallint("sort_order").notNull(),
  isTerminal: boolean("is_terminal").notNull().default(false),
});

/** A user's role tracks (e.g. "Full-stack", "Backend"), ranked. */
export const tracks = pgTable(
  "tracks",
  {
    id: id(),
    userId: userId(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    rank: smallint("rank").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.userId, t.key)],
);

// ---------- Profile ----------

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  name: text("name"),
  school: text("school"),
  gradDate: date("grad_date"),
  visaNotes: text("visa_notes"),
  strengths: text("strengths").array().notNull().default(sql`'{}'::text[]`),
  stack: text("stack").array().notNull().default(sql`'{}'::text[]`),
  /** [{ name, oneLiner, whenToUse }] */
  proofPoints: jsonb("proof_points").notNull().default(sql`'[]'::jsonb`),
  /** Ranked list of locations. */
  targetLocations: text("target_locations").array().notNull().default(sql`'{}'::text[]`),
  excludedIndustries: text("excluded_industries").array().notNull().default(sql`'{}'::text[]`),
  excludedCompanies: text("excluded_companies").array().notNull().default(sql`'{}'::text[]`),
  minComp: integer("min_comp"),
  startDateConstraints: text("start_date_constraints"),
  scoringWeights: jsonb("scoring_weights").notNull().default(sql`'{}'::jsonb`),
  outreachStrategy: jsonb("outreach_strategy").notNull().default(sql`'{}'::jsonb`),
  notificationPrefs: jsonb("notification_prefs").notNull().default(sql`'{}'::jsonb`),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------- Companies (shared cache) ----------

export const companies = pgTable(
  "companies",
  {
    id: id(),
    name: text("name").notNull(),
    domain: text("domain").unique(),
    careersUrl: text("careers_url"),
    atsType: atsType("ats_type"),
    atsSlug: text("ats_slug"),
    sizeBucket: text("size_bucket"),
    headcount: integer("headcount"),
    stage: text("stage"),
    funding: text("funding"),
    isYc: boolean("is_yc").notNull().default(false),
    ycBatch: text("yc_batch"),
    tier: smallint("tier"),
    isDefense: boolean("is_defense").notNull().default(false),
    defenseEvidence: text("defense_evidence"),
    description: text("description"),
    lastEnrichedAt: timestamp("last_enriched_at", { withTimezone: true }),
    /**
     * M9: true when a user created the row by watching a company. Only users who
     * watch it can read it (RLS), and it is removed when nobody watches it any more,
     * so one user's watch-list never shows up for anyone else.
     */
    addedByUser: boolean("added_by_user").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("companies_name_idx").on(sql`lower(${t.name})`)],
);

export const userCompanyPrefs = pgTable(
  "user_company_prefs",
  {
    userId: userId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    tierOverride: smallint("tier_override"),
    locationExempt: boolean("location_exempt").notNull().default(false),
    excluded: boolean("excluded").notNull().default(false),
    notes: text("notes"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.companyId] })],
);

// ---------- Runs ----------

export const runs = pgTable(
  "runs",
  {
    id: id(),
    userId: userId(),
    type: runType("type").notNull(),
    status: runStatus("status").notNull().default("queued"),
    /** Live progress: [{ name, status, at }]. Streamed to the UI via Realtime. */
    steps: jsonb("steps").notNull().default(sql`'[]'::jsonb`),
    triggerRunId: text("trigger_run_id"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    summary: text("summary"),
    errors: jsonb("errors").notNull().default(sql`'[]'::jsonb`),
    /** How results arrived: connector, link, upload or app (the app's own fetch). */
    channel: text("channel"),
    searchConfigId: uuid("search_config_id"),
    /** { leadsAdded, duplicates, filteredOut, eventsRecorded, ... } */
    counts: jsonb("counts").notNull().default(sql`'{}'::jsonb`),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("runs_id_user_id_key").on(t.id, t.userId), index().on(t.userId, t.createdAt)],
);

// ---------- Leads & applications ----------

export const leads = pgTable(
  "leads",
  {
    id: id(),
    userId: userId(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    companyName: text("company_name").notNull(),
    roleTitle: text("role_title").notNull(),
    location: text("location"),
    remoteType: remoteType("remote_type").notNull().default("unknown"),
    track: text("track"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    source: leadSource("source").notNull(),
    sourceUrl: text("source_url"),
    applyUrl: text("apply_url"),
    visaNote: text("visa_note"),
    experienceReq: text("experience_req"),
    compRange: text("comp_range"),
    /** { what, size, outreach, caveats } */
    notes: jsonb("notes").notNull().default(sql`'{}'::jsonb`),
    /** The original notes text, kept as-is (e.g. from the Sheet import). */
    notesRaw: text("notes_raw"),
    score: numeric("score", { precision: 6, scale: 2 }),
    scoreBreakdown: jsonb("score_breakdown").notNull().default(sql`'{}'::jsonb`),
    priorityBand: smallint("priority_band"),
    status: leadStatus("status").notNull().default("not_applied"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    dedupeKey: text("dedupe_key").notNull(),
    /** The run that added it (connector / import link / upload). */
    runId: uuid("run_id"),
    searchConfigId: uuid("search_config_id"),
    /** One line on why it's a good fit, written by the user's AI. */
    why: text("why"),
    /** The 0–1 factor values the AI reported; the app works out score and band from them (D4). */
    scoreFactors: jsonb("score_factors").notNull().default(sql`'{}'::jsonb`),
    /** When the AI last confirmed the posting is live. */
    verifiedLiveAt: timestamp("verified_live_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("leads_id_user_id_key").on(t.id, t.userId),
    unique("leads_user_dedupe_key").on(t.userId, t.dedupeKey),
    index().on(t.userId, t.status),
  ],
);

export const applications = pgTable(
  "applications",
  {
    id: id(),
    userId: userId(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    companyName: text("company_name").notNull(),
    leadId: uuid("lead_id"),
    position: text("position").notNull(),
    dateApplied: date("date_applied"),
    status: text("status")
      .notNull()
      .default("applied")
      .references(() => applicationStatuses.key),
    notes: text("notes"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    /** Normalized company + position + date applied. Stops re-imports from duplicating rows. */
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("applications_id_user_id_key").on(t.id, t.userId),
    unique("applications_user_dedupe_key").on(t.userId, t.dedupeKey),
    foreignKey({ columns: [t.leadId, t.userId], foreignColumns: [leads.id, leads.userId] }),
    index().on(t.userId, t.status),
  ],
);

export const applicationEvents = pgTable(
  "application_events",
  {
    id: id(),
    userId: userId(),
    applicationId: uuid("application_id").notNull(),
    type: applicationEventType("type").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    gmailMessageId: text("gmail_message_id"),
    /** Short summary only. Never the email body (hard rule). */
    summary: text("summary"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.applicationId, t.userId],
      foreignColumns: [applications.id, applications.userId],
    }).onDelete("cascade"),
    unique("application_events_user_message").on(t.userId, t.gmailMessageId),
  ],
);

// ---------- Outreach ----------

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    userId: userId(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    companyName: text("company_name"),
    name: text("name").notNull(),
    title: text("title"),
    contactType: contactType("contact_type").notNull().default("other"),
    linkedinUrl: text("linkedin_url"),
    email: text("email"),
    source: text("source"),
    /** Public page where the contact was found (required for contacts found by the AI, D20). */
    sourceUrl: text("source_url"),
    /** Facts from sources only. */
    notes: text("notes"),
    /** Confirmed by the user before drafting (D20). */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    /** Normalized company + name. Stops re-imports from duplicating contacts. */
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("contacts_id_user_id_key").on(t.id, t.userId),
    unique("contacts_user_dedupe_key").on(t.userId, t.dedupeKey),
  ],
);

export const outreach = pgTable(
  "outreach",
  {
    id: id(),
    userId: userId(),
    contactId: uuid("contact_id").notNull(),
    leadId: uuid("lead_id"),
    applicationId: uuid("application_id"),
    /** The role this outreach is about, as written (kept when no lead/application matches). */
    roleTitle: text("role_title"),
    channel: outreachChannel("channel").notNull(),
    connectionNote: text("connection_note"),
    followUpMessage: text("follow_up_message"),
    emailDraftId: text("email_draft_id"),
    emailSubject: text("email_subject"),
    emailBody: text("email_body"),
    status: outreachStatus("status").notNull().default("drafted"),
    dateSent: date("date_sent"),
    followUpDue: date("follow_up_due"),
    notes: text("notes"),
    /** Normalized contact + channel + role. Stops re-imports from duplicating rows. */
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("outreach_user_dedupe_key").on(t.userId, t.dedupeKey),
    foreignKey({ columns: [t.contactId, t.userId], foreignColumns: [contacts.id, contacts.userId] }).onDelete(
      "cascade",
    ),
    foreignKey({ columns: [t.leadId, t.userId], foreignColumns: [leads.id, leads.userId] }),
    foreignKey({
      columns: [t.applicationId, t.userId],
      foreignColumns: [applications.id, applications.userId],
    }),
  ],
);

// ---------- Pipeline support ----------

export const sourceCursors = pgTable(
  "source_cursors",
  {
    userId: userId(),
    source: text("source").notNull(),
    cursor: jsonb("cursor").notNull().default(sql`'{}'::jsonb`),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.source] })],
);

export const searchConfigs = pgTable(
  "search_configs",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    settings: jsonb("settings").notNull().default(sql`'{}'::jsonb`),
    schedule: text("schedule"),
    enabled: boolean("enabled").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("search_configs_id_user_id_key").on(t.id, t.userId)],
);

export const searchConfigVersions = pgTable(
  "search_config_versions",
  {
    id: id(),
    userId: userId(),
    searchConfigId: uuid("search_config_id").notNull(),
    version: integer("version").notNull(),
    settings: jsonb("settings").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.searchConfigId, t.version),
    foreignKey({
      columns: [t.searchConfigId, t.userId],
      foreignColumns: [searchConfigs.id, searchConfigs.userId],
    }).onDelete("cascade"),
  ],
);

export const filteredOut = pgTable(
  "filtered_out",
  {
    id: id(),
    userId: userId(),
    runId: uuid("run_id"),
    source: text("source").notNull(),
    company: text("company"),
    role: text("role"),
    url: text("url"),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.runId, t.userId], foreignColumns: [runs.id, runs.userId] }).onDelete("cascade"),
  ],
);

/**
 * Tables whose rows belong to one user. Each gets the standard owner policy in
 * 0001_rls.sql. The RLS tests iterate over this list.
 */
/** Per-user queue of work for the user's AI (D16). */
export const queueItems = pgTable(
  "queue_items",
  {
    id: id(),
    userId: userId(),
    kind: queueKind("kind").notNull(),
    status: queueStatus("status").notNull().default("open"),
    /** job_link: { url }; outreach: { leadId, note }; research_company: { company } */
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    leadId: uuid("lead_id"),
    resultNote: text("result_note"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.userId, t.status),
    foreignKey({ columns: [t.leadId, t.userId], foreignColumns: [leads.id, leads.userId] }).onDelete("set null"),
  ],
);

/** Postings the app fetched itself (D19) for the user's AI to judge. */
export const postings = pgTable(
  "postings",
  {
    id: id(),
    userId: userId(),
    /** simplify, greenhouse, ashby, lever */
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    companyName: text("company_name").notNull(),
    title: text("title").notNull(),
    location: text("location"),
    url: text("url").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    details: jsonb("details").notNull().default(sql`'{}'::jsonb`),
    status: postingStatus("status").notNull().default("new"),
    handedOutAt: timestamp("handed_out_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("postings_user_source_external").on(t.userId, t.source, t.externalId), index().on(t.userId, t.status)],
);

/** In-app notifications; the morning digest emails the unsent ones (D5). */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: userId(),
    /** new_application, status_change, auto_rejected, needs_reply, new_leads, no_run, follow_up_due */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    /** Stops the same event creating two notifications. */
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("notifications_user_dedupe").on(t.userId, t.dedupeKey), index().on(t.userId, t.createdAt)],
);

/** Emails from real people that need a reply (spec §3.1 step 5). Message id + summary only. */
export const inboxItems = pgTable(
  "inbox_items",
  {
    id: id(),
    userId: userId(),
    gmailMessageId: text("gmail_message_id").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    fromLabel: text("from_label"),
    companyName: text("company_name"),
    /** Short summary only, never the body (hard rule). */
    summary: text("summary").notNull(),
    applicationId: uuid("application_id"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("inbox_items_user_message").on(t.userId, t.gmailMessageId),
    foreignKey({ columns: [t.applicationId, t.userId], foreignColumns: [applications.id, applications.userId] }).onDelete(
      "set null",
    ),
  ],
);

/** Company name aliases for matching emails to applications (e.g. Twitch → Amazon). */
export const companyAliases = pgTable(
  "company_aliases",
  {
    id: id(),
    userId: userId(),
    /** Normalized (lower-case, trimmed) alias. */
    alias: text("alias").notNull(),
    companyName: text("company_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("company_aliases_user_alias").on(t.userId, t.alias)],
);

// ---------- Office Tower game (M10, D24) ----------

/** One row per user: cosmetic coins, XP and what they own. Never affects the app's real data. */
export const gameProfile = pgTable("game_profile", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  coins: integer("coins").notNull().default(0),
  xp: integer("xp").notNull().default(0),
  level: integer("level").notNull().default(1),
  suit: text("suit").notNull().default("hoodie"),
  /** Keys of suits and desk items bought (the starter ones are added on first visit). */
  owned: jsonb("owned").notNull().default(sql`'[]'::jsonb`),
  /** Desk items currently shown on the desk. */
  desk: jsonb("desk").notNull().default(sql`'[]'::jsonb`),
  calmMode: boolean("calm_mode").notNull().default(false),
  soundOn: boolean("sound_on").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** One play session. At most one active run per user; `version` guards against double clicks. */
export const gameRuns = pgTable(
  "game_runs",
  {
    id: id(),
    userId: userId(),
    state: text("state").notNull().default("active"), // active | won | clocked_out | quit
    floor: smallint("floor").notNull().default(0),
    enemyHp: integer("enemy_hp").notNull(),
    morale: integer("morale").notNull().default(100),
    energy: smallint("energy").notNull().default(3),
    combo: numeric("combo", { precision: 4, scale: 2 }).notNull().default("1"),
    lastCard: text("last_card"),
    /** Normalized company keys reached out to in this run (Referral bonus). */
    warm: jsonb("warm").notNull().default(sql`'[]'::jsonb`),
    coinsEarned: integer("coins_earned").notNull().default(0),
    xpEarned: integer("xp_earned").notNull().default(0),
    version: integer("version").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [unique("game_runs_id_user_id_key").on(t.id, t.userId), index().on(t.userId, t.state)],
);

/**
 * One row per real action that paid out (`action_key` like "apply:<lead id>").
 * The unique key means replaying or refreshing can never pay the same action twice.
 */
export const gameRewards = pgTable(
  "game_rewards",
  {
    id: id(),
    userId: userId(),
    runId: uuid("run_id").notNull(),
    actionKey: text("action_key").notNull(),
    kind: text("kind").notNull(), // apply | outreach | followup
    damage: integer("damage").notNull(),
    coins: integer("coins").notNull(),
    xp: integer("xp").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("game_rewards_user_action_key").on(t.userId, t.actionKey),
    foreignKey({ columns: [t.runId, t.userId], foreignColumns: [gameRuns.id, gameRuns.userId] }).onDelete("cascade"),
    index().on(t.userId, t.kind, t.createdAt),
  ],
);

export const USER_OWNED_TABLES = [
  "tracks",
  "profiles",
  "user_company_prefs",
  "runs",
  "leads",
  "applications",
  "application_events",
  "contacts",
  "outreach",
  "source_cursors",
  "search_configs",
  "search_config_versions",
  "filtered_out",
  "queue_items",
  "postings",
  "notifications",
  "inbox_items",
  "company_aliases",
  "game_profile",
  "game_runs",
  "game_rewards",
] as const;

/**
 * User-owned tables users can read only in part (some columns) and change only
 * through database functions. They have their own RLS tests.
 */
export const KEY_TABLES = ["import_keys"] as const;

/**
 * Import keys (D16): a user's AI uses one to read and write that user's data.
 * The key is shown once; only its SHA-256 hash and first characters are stored.
 * Users can read id/name/prefix/dates only (column grants in 0004), and create
 * or revoke keys only through create_import_key() / revoke_import_key().
 */
export const importKeys = pgTable(
  "import_keys",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("import_keys_user_idx").on(t.userId)],
);

/** Shared tables: readable by allowed users, written only by the server. */
export const SHARED_READ_TABLES = ["companies", "application_statuses"] as const;
