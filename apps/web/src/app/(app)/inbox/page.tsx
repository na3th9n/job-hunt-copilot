import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InboxView, type AliasRow, type InboxRow } from "./inbox-view";

export const metadata = { title: "Inbox · Job Hunt Copilot" };

/** Start of the "done in the last 30 days" list. */
function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export default function InboxPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InboxPageContent />
    </Suspense>
  );
}

async function InboxPageContent() {
  await getCurrentUser();
  const db = await createClient();
  const doneSince = daysAgoIso(30);
  const [open, done, aliases] = await Promise.all([
    db
      .from("inbox_items")
      .select("id, gmail_message_id, received_at, from_label, company_name, summary, application_id, done_at")
      .is("done_at", null)
      .order("received_at", { ascending: false })
      .limit(500),
    db
      .from("inbox_items")
      .select("id, gmail_message_id, received_at, from_label, company_name, summary, application_id, done_at")
      .gte("done_at", doneSince)
      .order("done_at", { ascending: false })
      .limit(100),
    db.from("company_aliases").select("id, alias, company_name").order("alias"),
  ]);
  const items = [...(open.data ?? []), ...(done.data ?? [])] as Omit<InboxRow, "application">[];

  const appIds = [...new Set(items.map((i) => i.application_id).filter(Boolean))] as string[];
  const apps = appIds.length ? ((await db.from("applications").select("id, company_name, position, status").in("id", appIds)).data ?? []) : [];
  const byId = new Map(apps.map((a) => [a.id as string, a as InboxRow["application"]]));

  return (
    <InboxView
      items={items.map((i) => ({ ...i, application: i.application_id ? (byId.get(i.application_id) ?? null) : null }))}
      aliases={(aliases.data ?? []) as AliasRow[]}
    />
  );
}
