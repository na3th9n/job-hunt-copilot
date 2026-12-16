import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SearchesView, type Search, type Version } from "./searches-view";

export const metadata = { title: "Searches · Job Hunt Copilot" };

export default function SearchesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SearchesContent />
    </Suspense>
  );
}

async function SearchesContent() {
  await getCurrentUser();
  const db = await createClient();
  const [{ data: configs }, { data: versions }] = await Promise.all([
    db.from("search_configs").select("id, name, settings, enabled, version, created_at").order("created_at"),
    db.from("search_config_versions").select("id, search_config_id, version, settings, created_at").order("version", { ascending: false }).limit(500),
  ]);
  return <SearchesView searches={(configs ?? []) as Search[]} versions={(versions ?? []) as Version[]} />;
}
