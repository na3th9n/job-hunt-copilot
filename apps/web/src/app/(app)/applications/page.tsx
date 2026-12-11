import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";
import { ApplicationsView, type ApplicationRow, type EventRow, type StatusRow } from "./applications-view";

export const metadata = { title: "Applications · Job Hunt Copilot" };

export default function ApplicationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ApplicationsPageContent />
    </Suspense>
  );
}

async function ApplicationsPageContent() {
  await getCurrentUser();
  const db = await createClient();
  const [apps, events, statuses] = await Promise.all([
    fetchAll<ApplicationRow>((from, to) =>
      db
        .from("applications")
        .select("id, company_name, position, date_applied, status, notes, last_activity_at, created_at, lead_id")
        .order("date_applied", { ascending: false, nullsFirst: false })
        .range(from, to),
    ),
    fetchAll<EventRow>((from, to) =>
      db.from("application_events").select("id, application_id, type, occurred_at, summary").order("occurred_at").range(from, to),
    ),
    db.from("application_statuses").select("key, label, sort_order, is_terminal").order("sort_order"),
  ]);
  return <ApplicationsView initialApps={apps} events={events} statuses={(statuses.data ?? []) as StatusRow[]} />;
}
