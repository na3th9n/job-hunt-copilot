import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";
import { LeadsView, type LeadRow } from "./leads-view";

export const metadata = { title: "Leads · Job Hunt Copilot" };

const COLUMNS =
  "id, company_name, role_title, location, track, source, status, priority_band, score, score_breakdown, why, verified_live_at, visa_note, experience_req, comp_range, posted_at, created_at, status_changed_at, apply_url, source_url, notes, notes_raw";

export default function LeadsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LeadsPageContent />
    </Suspense>
  );
}

async function LeadsPageContent() {
  await getCurrentUser();
  const db = await createClient();
  const leads = await fetchAll<LeadRow>((from, to) =>
    db.from("leads").select(COLUMNS).order("created_at", { ascending: false }).range(from, to),
  );
  return <LeadsView initialLeads={leads} />;
}
