CREATE TABLE "game_profile" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"coins" integer DEFAULT 0 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"suit" text DEFAULT 'hoodie' NOT NULL,
	"owned" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"desk" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"calm_mode" boolean DEFAULT false NOT NULL,
	"sound_on" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_rewards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"action_key" text NOT NULL,
	"kind" text NOT NULL,
	"damage" integer NOT NULL,
	"coins" integer NOT NULL,
	"xp" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_rewards_user_action_key" UNIQUE("user_id","action_key")
);
--> statement-breakpoint
CREATE TABLE "game_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"floor" smallint DEFAULT 0 NOT NULL,
	"enemy_hp" integer NOT NULL,
	"morale" integer DEFAULT 100 NOT NULL,
	"energy" smallint DEFAULT 3 NOT NULL,
	"combo" numeric(4, 2) DEFAULT '1' NOT NULL,
	"last_card" text,
	"warm" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"coins_earned" integer DEFAULT 0 NOT NULL,
	"xp_earned" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "game_runs_id_user_id_key" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "game_profile" ADD CONSTRAINT "game_profile_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_rewards" ADD CONSTRAINT "game_rewards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_rewards" ADD CONSTRAINT "game_rewards_run_id_user_id_game_runs_id_user_id_fk" FOREIGN KEY ("run_id","user_id") REFERENCES "public"."game_runs"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_runs" ADD CONSTRAINT "game_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_rewards_user_id_kind_created_at_index" ON "game_rewards" USING btree ("user_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "game_runs_user_id_state_index" ON "game_runs" USING btree ("user_id","state");--> statement-breakpoint
-- M10 (Office Tower): sanity checks, and only one active run per user.
ALTER TABLE "game_profile" ADD CONSTRAINT "game_profile_nonneg" CHECK (coins >= 0 AND xp >= 0 AND level >= 1);--> statement-breakpoint
ALTER TABLE "game_runs" ADD CONSTRAINT "game_runs_state_ok" CHECK (state IN ('active', 'won', 'clocked_out', 'quit'));--> statement-breakpoint
ALTER TABLE "game_rewards" ADD CONSTRAINT "game_rewards_kind_ok" CHECK (kind IN ('apply', 'outreach', 'followup'));--> statement-breakpoint
CREATE UNIQUE INDEX "game_runs_one_active" ON "game_runs" ("user_id") WHERE state = 'active';--> statement-breakpoint
-- Owner policy on the new user-owned tables (same rule as 0001_rls.sql).
-- The game is cosmetic: coins and items never unlock anything in the real app.
do $$
declare t text;
begin
  foreach t in array array['game_profile', 'game_runs', 'game_rewards'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = (select auth.uid()) and (select public.is_allowed()))
         with check (user_id = (select auth.uid()) and (select public.is_allowed()))',
      t || '_owner', t);
  end loop;
end $$;
