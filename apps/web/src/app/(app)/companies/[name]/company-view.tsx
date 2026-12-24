"use client";
/** One company's page (M9), drawn from rows already loaded (the demo passes made-up ones). */
import Link from "next/link";
import { useAppHref } from "@/components/app-env";
import { PageHeader } from "@/components/page-header";
import { LEAD_STATUS_LABEL, StatusDot, type LeadStatus } from "@/lib/labels";
import { CompanyActions, CompanyPrefsForm } from "./company-detail";

export type Lead = {
  id: string;
  company_name: string;
  role_title: string;
  location: string | null;
  status: LeadStatus;
  priority_band: number | null;
  apply_url: string | null;
  source_url: string | null;
  why: string | null;
  created_at: string;
};
export type App = { id: string; company_name: string; position: string; status: string; date_applied: string | null; notes: string | null };
export type Event = { id: string; application_id: string; type: string; occurred_at: string; summary: string | null };
export type Contact = {
  id: string;
  company_name: string | null;
  name: string;
  title: string | null;
  contact_type: string;
  linkedin_url: string | null;
  source_url: string | null;
  notes: string | null;
};
export type Outreach = { id: string; contact_id: string; channel: string; status: string; role_title: string | null; date_sent: string | null; follow_up_due: string | null };
export type Prefs = { company_id: string; tier_override: number | null; location_exempt: boolean; notes: string | null; companies: { name: string; tier: number | null } | null };
export type Shared = { name: string; tier: number | null; size_bucket: string | null; stage: string | null; is_yc: boolean; yc_batch: string | null; careers_url: string | null; description: string | null };

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const safeHref = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

export type CompanyViewProps = {
  name: string;
  companyKey: string;
  tier: number | null;
  prefs: Prefs | null;
  shared: Shared | null;
  leads: Lead[];
  apps: App[];
  events: Event[];
  contacts: Contact[];
  outreach: Outreach[];
  statusLabel: Record<string, string>;
  queued: boolean;
  searches: Array<{ id: string; name: string; boards: string[] }>;
};

export function CompanyView({ name, companyKey: key, tier, prefs, shared, leads, apps, events, contacts, outreach, statusLabel, queued, searches }: CompanyViewProps) {
  const href = useAppHref();
  const contactName = new Map(contacts.map((c) => [c.id, c.name]));
  return (
    <div data-testid="company-page">
      <div className="mb-2 text-sm">
        <Link href={href("/companies")} className="text-muted-foreground hover:text-foreground hover:underline">
          ← Companies
        </Link>
      </div>
      <PageHeader
        title={name}
        subtitle={
          <>
            {tier ? `Tier ${tier}${prefs?.tier_override != null ? " (yours)" : ""}` : "No tier"}
            {shared?.size_bucket && ` · ${shared.size_bucket}`}
            {shared?.stage && ` · ${shared.stage}`}
            {shared?.is_yc && ` · YC${shared.yc_batch ? ` ${shared.yc_batch}` : ""}`}
            {prefs ? " · On your watch-list" : ""}
            {safeHref(shared?.careers_url ?? null) && (
              <>
                {" · "}
                <a href={safeHref(shared!.careers_url)!} target="_blank" rel="noreferrer" className="underline">
                  Careers page
                </a>
              </>
            )}
          </>
        }
      />
      {shared?.description && <p className="mb-4 max-w-2xl text-sm text-muted-foreground">{shared.description}</p>}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <Section title={`Leads (${leads.length})`} testId="company-leads">
            {leads.length === 0 ? (
              <Empty>No leads at this company.</Empty>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {leads.map((l) => (
                    <tr key={l.id} className="border-t border-border first:border-t-0">
                      <td className="w-8 px-3 py-1.5 text-muted-foreground">{l.priority_band ? `P${l.priority_band}` : "–"}</td>
                      <td className="px-3 py-1.5">
                        <div>
                          {safeHref(l.apply_url ?? l.source_url) ? (
                            <a href={safeHref(l.apply_url ?? l.source_url)!} target="_blank" rel="noreferrer" className="hover:underline">
                              {l.role_title}
                            </a>
                          ) : (
                            l.role_title
                          )}
                        </div>
                        {l.why && <div className="text-xs text-muted-foreground">{l.why}</div>}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">{l.location ?? ""}</td>
                      <td className="px-3 py-1.5">
                        <span className="flex items-center gap-1.5">
                          <StatusDot status={l.status} />
                          {LEAD_STATUS_LABEL[l.status] ?? l.status}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-right text-muted-foreground">{day(l.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section title={`Applications (${apps.length})`} testId="company-applications">
            {apps.length === 0 ? (
              <Empty>No applications at this company.</Empty>
            ) : (
              <ul className="divide-y divide-border">
                {apps.map((a) => {
                  const evs = events.filter((e) => e.application_id === a.id);
                  return (
                    <li key={a.id} className="px-3 py-2 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium">{a.position}</span>
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <StatusDot status={a.status} />
                          {statusLabel[a.status] ?? a.status}
                          {a.date_applied && <span>· applied {day(a.date_applied)}</span>}
                        </span>
                      </div>
                      {a.notes && <p className="mt-1 text-xs whitespace-pre-line text-muted-foreground">{a.notes}</p>}
                      {evs.length > 0 && (
                        <ol className="mt-2 space-y-1 border-l border-border pl-3 text-xs" data-testid="company-timeline">
                          {evs.map((e) => (
                            <li key={e.id}>
                              <span className="text-muted-foreground">{day(e.occurred_at)}</span> · {e.type.replace(/_/g, " ")}
                              {e.summary && <span className="text-muted-foreground"> · {e.summary}</span>}
                            </li>
                          ))}
                        </ol>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title={`Contacts (${contacts.length})`} testId="company-contacts">
            {contacts.length === 0 ? (
              <Empty>No contacts yet. Use “Network at this company” and your AI will look for people from public sources.</Empty>
            ) : (
              <ul className="divide-y divide-border">
                {contacts.map((c) => (
                  <li key={c.id} className="px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3">
                      <span className="font-medium">{c.name}</span>
                      {c.title && <span className="text-muted-foreground">{c.title}</span>}
                      <span className="text-xs text-muted-foreground">{c.contact_type.replace(/_/g, " ")}</span>
                      {safeHref(c.linkedin_url) && (
                        <a href={safeHref(c.linkedin_url)!} target="_blank" rel="noreferrer" className="text-xs underline">
                          LinkedIn
                        </a>
                      )}
                      {safeHref(c.source_url) && (
                        <a href={safeHref(c.source_url)!} target="_blank" rel="noreferrer" className="text-xs underline">
                          Source
                        </a>
                      )}
                    </div>
                    {c.notes && <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`Outreach (${outreach.length})`} testId="company-outreach">
            {outreach.length === 0 ? (
              <Empty>No outreach at this company.</Empty>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {outreach.map((o) => (
                    <tr key={o.id} className="border-t border-border first:border-t-0">
                      <td className="px-3 py-1.5">{contactName.get(o.contact_id) ?? ""}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{o.role_title ?? ""}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{o.channel}</td>
                      <td className="px-3 py-1.5">{o.status.replace(/_/g, " ")}</td>
                      <td className="px-3 py-1.5 text-right text-muted-foreground">
                        {o.date_sent ? `sent ${day(o.date_sent)}` : ""}
                        {o.follow_up_due ? ` · follow up ${day(o.follow_up_due)}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>
        </div>

        <aside className="space-y-6">
          <CompanyActions name={name} companyKey={key} watched={Boolean(prefs)} queued={queued} searches={searches} />
          <CompanyPrefsForm
            name={name}
            initial={{ tierOverride: prefs?.tier_override ?? null, locationExempt: prefs?.location_exempt ?? false, notes: prefs?.notes ?? "" }}
            sharedTier={prefs?.companies?.tier ?? shared?.tier ?? null}
          />
        </aside>
      </div>
    </div>
  );
}

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section data-testid={testId}>
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      <div className="overflow-hidden rounded-md border border-border">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-3 text-sm text-muted-foreground">{children}</p>;
}
