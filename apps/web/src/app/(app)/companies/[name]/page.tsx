import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { companyKey } from "../group";
import { CompanyView, type App, type Contact, type Event, type Lead, type Outreach, type Prefs, type Shared } from "./company-view";

export const metadata = { title: "Company · Job Hunt Copilot" };

/**
 * One sample value so the build can pre-draw the page shell (the sidebar reads
 * the URL). Every real company page is drawn per request, for the signed-in user.
 */
export function generateStaticParams() {
  return [{ name: "example" }];
}

export default function CompanyPage({ params }: { params: Promise<{ name: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CompanyContent params={params} />
    </Suspense>
  );
}

async function CompanyContent({ params }: { params: Promise<{ name: string }> }) {
  await getCurrentUser();
  const { name: raw } = await params;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {}
  const key = companyKey(decoded);
  if (!key) notFound();
  const db = await createClient();
  const mine = <T extends { company_name: string | null }>(rows: T[]) => rows.filter((r) => companyKey(r.company_name) === key);

  const [allLeads, allApps, allContacts, prefsRes, searchesRes, statusesRes, queueRes] = await Promise.all([
    fetchAll<Lead>((f, t) =>
      db.from("leads").select("id, company_name, role_title, location, status, priority_band, apply_url, source_url, why, created_at").order("created_at", { ascending: false }).range(f, t),
    ),
    fetchAll<App>((f, t) => db.from("applications").select("id, company_name, position, status, date_applied, notes").order("date_applied", { ascending: false, nullsFirst: false }).range(f, t)),
    fetchAll<Contact>((f, t) => db.from("contacts").select("id, company_name, name, title, contact_type, linkedin_url, source_url, notes").order("id").range(f, t)),
    db.from("user_company_prefs").select("company_id, tier_override, location_exempt, notes, companies(name, tier)"),
    db.from("search_configs").select("id, name, settings").order("created_at"),
    db.from("application_statuses").select("key, label"),
    db.from("queue_items").select("payload, status").eq("kind", "research_company").in("status", ["open", "claimed"]),
  ]);
  const leads = mine(allLeads);
  const apps = mine(allApps);
  const contacts = mine(allContacts);
  const prefs = ((prefsRes.data ?? []) as unknown as Prefs[]).find((p) => companyKey(p.companies?.name) === key) ?? null;

  const spellings = [...leads, ...apps, ...contacts].map((r) => r.company_name?.trim()).filter(Boolean) as string[];
  const name = prefs?.companies?.name ?? mostCommon(spellings) ?? decoded.trim();

  const [eventsRes, outreachRes, sharedRes] = await Promise.all([
    apps.length ? db.from("application_events").select("id, application_id, type, occurred_at, summary").in("application_id", apps.map((a) => a.id)).order("occurred_at") : Promise.resolve({ data: [] }),
    contacts.length
      ? db.from("outreach").select("id, contact_id, channel, status, role_title, date_sent, follow_up_due").in("contact_id", contacts.map((c) => c.id)).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    db.from("companies").select("name, tier, size_bucket, stage, is_yc, yc_batch, careers_url, description").ilike("name", name.replace(/[\\%_*]/g, "_")).limit(5),
  ]);
  const events = (eventsRes.data ?? []) as Event[];
  const outreach = (outreachRes.data ?? []) as Outreach[];
  const shared = ((sharedRes.data ?? []) as Shared[]).find((c) => companyKey(c.name) === key) ?? null;
  const statusLabel = Object.fromEntries((statusesRes.data ?? []).map((s) => [s.key as string, s.label as string]));
  const queued = (queueRes.data ?? []).some((q) => companyKey((q.payload as { company?: string })?.company) === key);
  const searches = (searchesRes.data ?? []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
    boards: (((s.settings as { atsBoards?: string[] })?.atsBoards ?? []) as string[]).filter((b) => companyKey(b.split("/")[1]?.replace(/[-_.]/g, " ")) === key),
  }));

  const tier = prefs?.tier_override ?? prefs?.companies?.tier ?? shared?.tier ?? null;

  return (
    <CompanyView
      name={name}
      companyKey={key}
      tier={tier}
      prefs={prefs}
      shared={shared}
      leads={leads}
      apps={apps}
      events={events}
      contacts={contacts}
      outreach={outreach}
      statusLabel={statusLabel}
      queued={queued}
      searches={searches}
    />
  );
}

function mostCommon(xs: string[]): string | null {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [x, c] of m) if (c > n) [best, n] = [x, c];
  return best;
}
