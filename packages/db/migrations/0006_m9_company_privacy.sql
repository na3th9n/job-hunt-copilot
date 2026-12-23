ALTER TABLE "companies" ADD COLUMN "added_by_user" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- M9: a company a user added by watching it is readable only by users who
-- watch it, so nobody can read another user's watch-list from the shared table.
DROP POLICY IF EXISTS companies_read ON public.companies;--> statement-breakpoint
CREATE POLICY companies_read ON public.companies FOR SELECT TO authenticated
  USING (
    (select public.is_allowed())
    AND (
      NOT added_by_user
      OR EXISTS (
        SELECT 1 FROM public.user_company_prefs p
        WHERE p.company_id = companies.id AND p.user_id = (select auth.uid())
      )
    )
  );--> statement-breakpoint
-- When the last watcher of a user-added company stops watching it (or deletes
-- their account), the company row goes too: "delete my data" leaves nothing behind.
CREATE OR REPLACE FUNCTION public.drop_unwatched_user_company() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.companies c
  WHERE c.id = OLD.company_id
    AND c.added_by_user
    AND NOT EXISTS (SELECT 1 FROM public.user_company_prefs p WHERE p.company_id = OLD.company_id);
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.drop_unwatched_user_company() FROM public, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER user_company_prefs_drop_unwatched
  AFTER DELETE ON public.user_company_prefs
  FOR EACH ROW EXECUTE FUNCTION public.drop_unwatched_user_company();
