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
  bigint,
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
export const runType = pgEnum("run_type", ["daily", "manual", "outreach", "test"]);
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
    tokensUsed: bigint("tokens_used", { mode: "number" }).notNull().default(0),
    costEstimate: numeric("cost_estimate", { precision: 10, scale: 4 }).notNull().default("0"),
    errors: jsonb("errors").notNull().default(sql`'[]'::jsonb`),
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

/** Server-only: no RLS policy grants users access, so tokens never reach the browser. */
export const gmailTokens = pgTable("gmail_tokens", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  encryptedRefreshToken: text("encrypted_refresh_token").notNull(),
  scopes: text("scopes").array().notNull(),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
});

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

export const extensionSites = pgTable(
  "extension_sites",
  {
    userId: userId(),
    domain: text("domain").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    /** { listUrl, selectors } */
    extractorConfig: jsonb("extractor_config").notNull().default(sql`'{}'::jsonb`),
    dailyCaps: jsonb("daily_caps").notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [primaryKey({ columns: [t.userId, t.domain] })],
);

/**
 * Tables whose rows belong to one user. Each gets the standard owner policy in
 * 0001_rls.sql. The RLS tests iterate over this list.
 */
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
  "extension_sites",
] as const;

/** User-owned tables that users can't touch at all (server-only). */
export const SERVER_ONLY_TABLES = ["gmail_tokens"] as const;

/** Shared tables: readable by allowed users, written only by the server. */
export const SHARED_READ_TABLES = ["companies", "application_statuses"] as const;
