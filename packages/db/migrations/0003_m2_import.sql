ALTER TYPE "public"."lead_source" ADD VALUE 'import';--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "company_name" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "notes_raw" text;--> statement-breakpoint
ALTER TABLE "outreach" ADD COLUMN "role_title" text;--> statement-breakpoint
ALTER TABLE "outreach" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_dedupe_key" UNIQUE("user_id","dedupe_key");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_user_dedupe_key" UNIQUE("user_id","dedupe_key");--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_user_dedupe_key" UNIQUE("user_id","dedupe_key");--> statement-breakpoint
-- One call for "is the signed-in user allowed, and are they admin?" (M2 click-lag fix:
-- the app used to make two separate calls on every page load).
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'allowed', coalesce(bool_or(true), false),
    'admin', coalesce(bool_or(a.is_admin), false)
  )
  from auth.users u
  join public.allow_list a on a.email = lower(u.email)
  where u.id = auth.uid() and u.email_confirmed_at is not null;
$$;--> statement-breakpoint
revoke all on function public.my_access() from public, anon;--> statement-breakpoint
grant execute on function public.my_access() to authenticated;
