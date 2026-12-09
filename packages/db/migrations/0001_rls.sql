-- Row Level Security for every table in `public` (spec §5, §6.6).
--
-- Rules:
-- 1. A user sees and changes only rows where user_id = their own id.
-- 2. ...and only if their (confirmed) email is on the allow-list.
-- 3. Shared tables (companies, application_statuses) are read-only for users.
-- 4. gmail_tokens has RLS on and no user policy: only the server can touch it.
-- The test suite fails if any public table has RLS off.

-- Is the signed-in user on the allow-list? SECURITY DEFINER so it can read
-- auth.users and allow_list; it only ever answers about the caller.
create or replace function public.is_allowed() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.allow_list a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.allow_list a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null and a.is_admin
  );
$$;

revoke all on function public.is_allowed() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_allowed() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Allow-list emails are always stored lower-case.
alter table public.allow_list add constraint allow_list_email_lower check (email = lower(email));

-- Owner policy on every user-owned table.
do $$
declare t text;
begin
  foreach t in array array[
    'tracks', 'profiles', 'user_company_prefs', 'runs', 'leads', 'applications',
    'application_events', 'contacts', 'outreach', 'source_cursors', 'search_configs',
    'search_config_versions', 'filtered_out', 'extension_sites'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = (select auth.uid()) and (select public.is_allowed()))
         with check (user_id = (select auth.uid()) and (select public.is_allowed()))',
      t || '_owner', t);
  end loop;
end $$;

-- Server-only table: RLS on, no policies, no grants.
alter table public.gmail_tokens enable row level security;
revoke all on table public.gmail_tokens from anon, authenticated;

-- Shared, read-only for allowed users.
alter table public.companies enable row level security;
create policy companies_read on public.companies for select to authenticated
  using ((select public.is_allowed()));

alter table public.application_statuses enable row level security;
create policy application_statuses_read on public.application_statuses for select to authenticated
  using ((select public.is_allowed()));

-- Allow-list: a user may read only their own entry (to know if they're admin).
alter table public.allow_list enable row level security;
create policy allow_list_read_own on public.allow_list for select to authenticated
  using (email = lower((select auth.jwt()) ->> 'email') and (select public.is_allowed()));

-- Live run progress on the Runs page (Realtime respects RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.runs;
  end if;
end $$;
