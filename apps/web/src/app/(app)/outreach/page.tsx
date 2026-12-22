import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { OutreachView, type ContactRow, type OutreachRow, type QueueRow } from "./outreach-view";

export const metadata = { title: "Outreach · Job Hunt Copilot" };

const CONTACT_COLS = "id, company_name, name, title, contact_type, linkedin_url, email, source, source_url, notes, confirmed_at, created_at";
const OUTREACH_COLS =
  "id, contact_id, lead_id, application_id, role_title, channel, connection_note, follow_up_message, email_subject, email_body, status, date_sent, follow_up_due, notes, created_at";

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
  const [contacts, outreach, { data: queue }] = await Promise.all([
    fetchAll<ContactRow>((from, to) => db.from("contacts").select(CONTACT_COLS).order("created_at", { ascending: false }).range(from, to)),
    fetchAll<OutreachRow>((from, to) => db.from("outreach").select(OUTREACH_COLS).order("created_at", { ascending: false }).range(from, to)),
    db
      .from("queue_items")
      .select("id, kind, status, payload, lead_id, result_note, created_at, claimed_at, done_at")
      .in("kind", ["outreach", "research_company"])
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  const leadIds = [...new Set((queue ?? []).map((q) => q.lead_id).filter(Boolean))] as string[];
  const { data: leads } = leadIds.length
    ? await db.from("leads").select("id, company_name, role_title").in("id", leadIds)
    : { data: [] as Array<{ id: string; company_name: string; role_title: string }> };
  const leadById = new Map((leads ?? []).map((l) => [l.id as string, l]));
  const queueRows: QueueRow[] = (queue ?? []).map((q) => {
    const l = q.lead_id ? leadById.get(q.lead_id) : null;
    const payload = (q.payload ?? {}) as { company?: string; role?: string };
    return {
      id: q.id,
      kind: q.kind,
      status: q.status,
      company: l?.company_name ?? payload.company ?? "Unknown company",
      role: l?.role_title ?? payload.role ?? null,
      note: q.result_note,
      at: q.done_at ?? q.claimed_at ?? q.created_at,
    };
  });

  return (
    <div>
      <PageHeader
        title="Outreach"
        subtitle={
          <span data-testid="outreach-counts">
            {outreach.length} outreach {outreach.length === 1 ? "row" : "rows"} · {contacts.length} {contacts.length === 1 ? "contact" : "contacts"}. Your AI drafts; you send.
          </span>
        }
      />
      <OutreachView contacts={contacts} outreach={outreach} queue={queueRows} />
    </div>
  );
}
