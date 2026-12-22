import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RunsLive, type RunRow } from "./runs-live";

export const metadata = { title: "Runs · Job Hunt Copilot" };

export default function RunsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RunsPageContent />
    </Suspense>
  );
}

async function RunsPageContent() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("runs")
    .select("id, type, status, steps, started_at, finished_at, summary, errors, created_at, channel, counts, last_activity_at")
    .order("created_at", { ascending: false })
    .limit(50);
  return <RunsLive userId={user.id} initialRuns={(data ?? []) as RunRow[]} />;
}
