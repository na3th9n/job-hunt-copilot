import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FilteredView, type FilteredRow, type FilteredRun } from "./filtered-view";

export const metadata = { title: "Filtered out · Job Hunt Copilot" };

/** How many of the most recent filtered-out postings to show. */
const LIMIT = 2000;

export default function FilteredPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FilteredContent />
    </Suspense>
  );
}

async function FilteredContent() {
  await getCurrentUser();
  const db = await createClient();
  const { data: rows } = await db
    .from("filtered_out")
    .select("id, run_id, source, company, role, url, reason, created_at")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  const runIds = [...new Set((rows ?? []).map((r) => r.run_id).filter(Boolean))] as string[];
  const { data: runs } = runIds.length
    ? await db.from("runs").select("id, type, started_at, created_at, channel").in("id", runIds.slice(0, 300))
    : { data: [] };
  return <FilteredView rows={(rows ?? []) as FilteredRow[]} runs={(runs ?? []) as FilteredRun[]} limit={LIMIT} />;
}
