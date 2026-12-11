import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";

export const metadata = { title: "Outreach · Job Hunt Copilot" };

export default function OutreachPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OutreachPageContent />
    </Suspense>
  );
}

async function OutreachPageContent() {
  await getCurrentUser();
  const db = await createClient();
  const [{ count: outreach }, { count: contacts }] = await Promise.all([
    db.from("outreach").select("id", { count: "exact", head: true }),
    db.from("contacts").select("id", { count: "exact", head: true }),
  ]);
  return (
    <div>
      <PageHeader title="Outreach" />
      <p className="text-muted-foreground" data-testid="outreach-counts">
        {outreach ? `${outreach} outreach rows and ${contacts ?? 0} contacts are saved from your import. ` : ""}
        The outreach workspace arrives in Milestone 8.
      </p>
    </div>
  );
}
