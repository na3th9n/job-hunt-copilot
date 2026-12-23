import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { CompaniesView } from "./companies-view";
import { groupCompanies, type GroupInput } from "./group";

export const metadata = { title: "Companies · Job Hunt Copilot" };

export default function CompaniesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CompaniesContent />
    </Suspense>
  );
}

async function CompaniesContent() {
  await getCurrentUser();
  const db = await createClient();
  const [leads, applications, contacts, outreach, prefs, statuses] = await Promise.all([
    fetchAll<GroupInput["leads"][number]>((from, to) => db.from("leads").select("company_name, status, priority_band, created_at").order("id").range(from, to)),
    fetchAll<GroupInput["applications"][number]>((from, to) =>
      db.from("applications").select("company_name, status, date_applied, last_activity_at, created_at").order("id").range(from, to),
    ),
    fetchAll<GroupInput["contacts"][number]>((from, to) => db.from("contacts").select("id, company_name").order("id").range(from, to)),
    fetchAll<GroupInput["outreach"][number]>((from, to) => db.from("outreach").select("contact_id, status").order("id").range(from, to)),
    db.from("user_company_prefs").select("tier_override, location_exempt, notes, companies(name, tier)"),
    db.from("application_statuses").select("key, label"),
  ]);
  const companies = groupCompanies({
    leads,
    applications,
    contacts,
    outreach,
    prefs: (prefs.data ?? []) as unknown as GroupInput["prefs"],
  });
  const labels = Object.fromEntries((statuses.data ?? []).map((s) => [s.key as string, s.label as string]));
  return <CompaniesView companies={companies} statusLabels={labels} />;
}
