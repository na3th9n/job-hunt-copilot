CREATE TYPE "public"."posting_status" AS ENUM('new', 'handed_out', 'judged');--> statement-breakpoint
CREATE TYPE "public"."queue_kind" AS ENUM('job_link', 'outreach', 'research_company');--> statement-breakpoint
CREATE TYPE "public"."queue_status" AS ENUM('open', 'claimed', 'done', 'failed', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."run_type" ADD VALUE 'job_search';--> statement-breakpoint
ALTER TYPE "public"."run_type" ADD VALUE 'tracking';--> statement-breakpoint
ALTER TYPE "public"."run_type" ADD VALUE 'fetch';--> statement-breakpoint
CREATE TABLE "company_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"alias" text NOT NULL,
	"company_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_aliases_user_alias" UNIQUE("user_id","alias")
);
--> statement-breakpoint
CREATE TABLE "inbox_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"gmail_message_id" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"from_label" text,
	"company_name" text,
	"summary" text NOT NULL,
	"application_id" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_items_user_message" UNIQUE("user_id","gmail_message_id")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"link" text,
	"dedupe_key" text,
	"read_at" timestamp with time zone,
	"emailed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_user_dedupe" UNIQUE("user_id","dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "postings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"company_name" text NOT NULL,
	"title" text NOT NULL,
	"location" text,
	"url" text NOT NULL,
	"posted_at" timestamp with time zone,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "posting_status" DEFAULT 'new' NOT NULL,
	"handed_out_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "postings_user_source_external" UNIQUE("user_id","source","external_id")
);
--> statement-breakpoint
CREATE TABLE "queue_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "queue_kind" NOT NULL,
	"status" "queue_status" DEFAULT 'open' NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"lead_id" uuid,
	"result_note" text,
	"claimed_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "search_config_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "score_factors" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "verified_live_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outreach" ADD COLUMN "email_subject" text;--> statement-breakpoint
ALTER TABLE "outreach" ADD COLUMN "email_body" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "channel" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "search_config_id" uuid;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "counts" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "last_activity_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_aliases" ADD CONSTRAINT "company_aliases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_application_id_user_id_applications_id_user_id_fk" FOREIGN KEY ("application_id","user_id") REFERENCES "public"."applications"("id","user_id") ON DELETE set null ("application_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postings" ADD CONSTRAINT "postings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_items" ADD CONSTRAINT "queue_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_items" ADD CONSTRAINT "queue_items_lead_id_user_id_leads_id_user_id_fk" FOREIGN KEY ("lead_id","user_id") REFERENCES "public"."leads"("id","user_id") ON DELETE set null ("lead_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_user_id_created_at_index" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "postings_user_id_status_index" ON "postings" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "queue_items_user_id_status_index" ON "queue_items" USING btree ("user_id","status");--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_user_message" UNIQUE("user_id","gmail_message_id");--> statement-breakpoint-- Owner policy on the new user-owned tables (same rule as 0001_rls.sql).
do $$
declare t text;
begin
  foreach t in array array['queue_items', 'postings', 'notifications', 'inbox_items', 'company_aliases'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = (select auth.uid()) and (select public.is_allowed()))
         with check (user_id = (select auth.uid()) and (select public.is_allowed()))',
      t || '_owner', t);
  end loop;
end $$;--> statement-breakpoint
-- Checks an import key (D16). Returns the owner's id if the key exists, isn't
-- revoked and its owner is still on the allow-list; otherwise null. Records
-- when the key was last used (at most once a minute). Server only: the web
-- app's connector calls it with the database owner role.
create or replace function public.verify_import_key(p_key text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_user uuid;
begin
  if p_key is null or p_key !~ '^jhc_[0-9a-f]{48}$' then
    return null;
  end if;
  select k.id, k.user_id into v_id, v_user
  from public.import_keys k
  join auth.users u on u.id = k.user_id
  join public.allow_list a on a.email = lower(u.email)
  where k.key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex')
    and k.revoked_at is null
    and u.email_confirmed_at is not null;
  if v_id is null then
    return null;
  end if;
  update public.import_keys set last_used_at = now()
  where id = v_id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  return v_user;
end;
$$;--> statement-breakpoint
revoke all on function public.verify_import_key(text) from public, anon, authenticated;
