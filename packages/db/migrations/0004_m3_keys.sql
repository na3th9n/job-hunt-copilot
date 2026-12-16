CREATE TABLE "import_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "import_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
DROP TABLE "extension_sites" CASCADE;--> statement-breakpoint
DROP TABLE "gmail_tokens" CASCADE;--> statement-breakpoint
ALTER TABLE "import_keys" ADD CONSTRAINT "import_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_keys_user_idx" ON "import_keys" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "tokens_used";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "cost_estimate";--> statement-breakpoint-- Import keys (D16). Users read their own keys' safe columns only; the hash is
-- never readable from the browser. Keys are created and revoked only through
-- the two functions below.
alter table public.import_keys enable row level security;--> statement-breakpoint
create policy import_keys_owner on public.import_keys for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_allowed()));--> statement-breakpoint
revoke all on public.import_keys from public, anon, authenticated;--> statement-breakpoint
grant select (id, user_id, name, prefix, created_at, last_used_at, revoked_at) on public.import_keys to authenticated;--> statement-breakpoint
-- Creates a key for the signed-in user and returns it. This is the only time
-- the plain key exists; the table keeps its SHA-256 hash and first 12 characters.
create or replace function public.create_import_key(p_name text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_key text;
begin
  if v_user is null or not public.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if length(v_name) < 1 or length(v_name) > 60 then
    raise exception 'Give the key a name (up to 60 characters)' using errcode = '22023';
  end if;
  if (select count(*) from public.import_keys where user_id = v_user and revoked_at is null) >= 10 then
    raise exception 'You already have 10 active keys. Revoke one first.' using errcode = '22023';
  end if;
  v_key := 'jhc_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.import_keys (user_id, name, prefix, key_hash)
  values (v_user, v_name, left(v_key, 12), encode(extensions.digest(v_key, 'sha256'), 'hex'));
  return v_key;
end;
$$;--> statement-breakpoint
create or replace function public.revoke_import_key(p_id uuid) returns boolean
language sql volatile security definer set search_path = ''
as $$
  with r as (
    update public.import_keys set revoked_at = now()
    where id = p_id and user_id = auth.uid() and revoked_at is null and public.is_allowed()
    returning 1
  )
  select exists (select 1 from r);
$$;--> statement-breakpoint
revoke all on function public.create_import_key(text) from public, anon;--> statement-breakpoint
revoke all on function public.revoke_import_key(uuid) from public, anon;--> statement-breakpoint
grant execute on function public.create_import_key(text) to authenticated;--> statement-breakpoint
grant execute on function public.revoke_import_key(uuid) to authenticated;--> statement-breakpoint
-- Saves a search config and keeps every version (D7). p_id null = new config.
-- Runs as the caller, so RLS applies. Returns the config id.
create or replace function public.save_search_config(p_id uuid, p_name text, p_settings jsonb) returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_version int;
begin
  if v_id is null then
    insert into public.search_configs (user_id, name, settings, version)
    values (auth.uid(), p_name, p_settings, 1)
    returning id, version into v_id, v_version;
  else
    update public.search_configs
    set name = p_name, settings = p_settings, version = version + 1
    where id = v_id
    returning version into v_version;
    if v_version is null then
      raise exception 'search not found' using errcode = 'P0002';
    end if;
  end if;
  insert into public.search_config_versions (user_id, search_config_id, version, settings)
  values (auth.uid(), v_id, v_version, jsonb_build_object('name', p_name, 'settings', p_settings));
  return v_id;
end;
$$;--> statement-breakpoint
revoke all on function public.save_search_config(uuid, text, jsonb) from public, anon;--> statement-breakpoint
grant execute on function public.save_search_config(uuid, text, jsonb) to authenticated;
