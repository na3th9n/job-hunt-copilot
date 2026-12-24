"use client";
/** Each demo page: the real view, fed from the demo state instead of the database. */
import { PROMPTS, PROMPT_VERSION } from "@jhc/core/prompts";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { PageHeader } from "@/components/page-header";
import { ApplicationsView } from "@/app/(app)/applications/applications-view";
import { CompanyView } from "@/app/(app)/companies/[name]/company-view";
import { CompaniesView } from "@/app/(app)/companies/companies-view";
import { companyKey, groupCompanies } from "@/app/(app)/companies/group";
import { ImportView } from "@/app/(app)/import/import-view";
import { ResultsUpload } from "@/app/(app)/import/results-upload";
import { InboxView } from "@/app/(app)/inbox/inbox-view";
import { FilteredView } from "@/app/(app)/leads/filtered/filtered-view";
import { LeadsView } from "@/app/(app)/leads/leads-view";
import { OutreachView } from "@/app/(app)/outreach/outreach-view";
import { RunsView } from "@/app/(app)/runs/runs-view";
import { KeysView } from "@/app/(app)/settings/ai/keys-view";
import { PromptsView } from "@/app/(app)/settings/ai/prompts-view";
import { SetupSteps } from "@/app/(app)/settings/ai/setup-steps";
import { DataView } from "@/app/(app)/settings/data/data-view";
import { ProfileForm } from "@/app/(app)/settings/profile-form";
import { SearchesView } from "@/app/(app)/settings/searches/searches-view";
import { RunHealth, type LastRun } from "@/app/(app)/today/run-health";
import { DigestToggle, Notifications, RunDailyButton } from "@/app/(app)/today/today-client";
import { DEMO_APP_URL, promptContext } from "./actions";
import { COMPANIES, DEMO_USER, STATUSES, groupInput } from "./seed";
import { useDemo, useKeyWhenShown } from "./store";

const statusLabels = Object.fromEntries(STATUSES.map((s) => [s.key, s.label]));

export function TodayScreen() {
  const s = useDemo();
  const shown = useKeyWhenShown();
  const runs = Object.fromEntries(
    (["job_search", "tracking", "daily", "fetch"] as const).map((k) => [k, (s.runs.find((r) => r.type === k) ?? null) as LastRun | null]),
  );
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Today" subtitle="What changed since your last look, and whether your AI's daily run arrived.">
        <RunDailyButton />
      </PageHeader>
      <RunHealth runs={runs} hasSearch={s.searches.some((x) => x.enabled)} nowIso={new Date().toISOString()} runsHref="/demo/runs" />
      <Notifications key={`n${shown}`} initial={s.notifications} />
      <DigestToggle key={`d${shown}`} initial={s.digestEmail} />
    </div>
  );
}

export function LeadsScreen() {
  const s = useDemo();
  return <LeadsView key={useKeyWhenShown()} initialLeads={s.leads} />;
}

export function FilteredScreen() {
  const s = useDemo();
  return <FilteredView rows={s.filtered} runs={s.runs} limit={2000} />;
}

export function ApplicationsScreen() {
  const s = useDemo();
  return <ApplicationsView key={useKeyWhenShown()} initialApps={s.applications} events={s.events} statuses={STATUSES} />;
}

export function InboxScreen() {
  const s = useDemo();
  const items = s.inbox.map((i) => ({ ...i, application: s.applications.find((a) => a.id === i.application_id) ?? null }));
  return <InboxView key={useKeyWhenShown()} items={items} aliases={s.aliases} />;
}

export function OutreachScreen() {
  const s = useDemo();
  const shown = useKeyWhenShown();
  const queue = s.queue.filter((q) => q.kind !== "job_link");
  return (
    <div>
      <PageHeader
        title="Outreach"
        subtitle={
          <span data-testid="outreach-counts">
            {s.outreach.length} outreach {s.outreach.length === 1 ? "row" : "rows"} · {s.contacts.length} {s.contacts.length === 1 ? "contact" : "contacts"}. Your AI drafts; you send.
          </span>
        }
      />
      <OutreachView key={shown} contacts={s.contacts} outreach={s.outreach} queue={queue} />
    </div>
  );
}

export function CompaniesScreen() {
  const s = useDemo();
  const companies = useMemo(() => groupCompanies(groupInput(s)), [s]);
  return <CompaniesView companies={companies} statusLabels={statusLabels} />;
}

export function CompanyScreen() {
  const s = useDemo();
  const { name: raw } = useParams<{ name: string }>();
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {}
  const key = companyKey(decoded);
  const shown = useKeyWhenShown();
  const mine = <T extends { company_name: string | null }>(rows: T[]) => rows.filter((r) => companyKey(r.company_name) === key);
  const leads = mine(s.leads);
  const apps = mine(s.applications);
  const contacts = mine(s.contacts);
  const pref = s.prefs.find((p) => companyKey(p.name) === key);
  const shared = COMPANIES.find((c) => companyKey(c.name) === key) ?? null;
  const name = pref?.name ?? shared?.name ?? leads[0]?.company_name ?? apps[0]?.company_name ?? decoded.trim();
  const prefs = pref
    ? { company_id: key, tier_override: pref.tierOverride, location_exempt: pref.locationExempt, notes: pref.notes, companies: { name, tier: shared?.tier ?? null } }
    : null;
  return (
    <CompanyView
      // A new company, or changed data, starts its forms afresh.
      key={`${key}:${shown}`}
      name={name}
      companyKey={key}
      tier={pref?.tierOverride ?? shared?.tier ?? null}
      prefs={prefs}
      shared={shared}
      leads={leads}
      apps={apps}
      events={s.events.filter((e) => apps.some((a) => a.id === e.application_id))}
      contacts={contacts}
      outreach={s.outreach.filter((o) => contacts.some((c) => c.id === o.contact_id))}
      statusLabel={statusLabels}
      queued={s.queue.some((q) => q.kind === "research_company" && (q.status === "open" || q.status === "claimed") && companyKey(q.company) === key)}
      searches={s.searches.map((x) => ({
        id: x.id,
        name: x.name,
        boards: (x.settings.atsBoards ?? []).filter((b) => companyKey(b.split("/")[1]?.replace(/[-_.]/g, " ")) === key),
      }))}
    />
  );
}

export function ProfileScreen() {
  const s = useDemo();
  return <ProfileForm key={useKeyWhenShown()} initial={s.profile} />;
}

export function SearchesScreen() {
  const s = useDemo();
  return <SearchesView searches={s.searches} versions={s.versions} />;
}

export function AiScreen() {
  const s = useDemo();
  const ctx = promptContext(s);
  const prompts = PROMPTS.map((p) => ({ id: p.id, title: p.title, summary: p.summary, text: p.build(ctx) }));
  return (
    <div className="space-y-5">
      <p className="rounded-md border border-border bg-accent/40 p-3 text-sm" data-testid="demo-ai-note">
        These are the real setup steps and prompts, filled in from the demo profile. The address and keys are made up, so nothing here connects to anything.
      </p>
      <KeysView keys={s.keys} />
      <SetupSteps appUrl={DEMO_APP_URL} base="/demo" />
      <PromptsView prompts={prompts} version={PROMPT_VERSION} />
    </div>
  );
}

export function DataScreen() {
  const s = useDemo();
  const json = JSON.stringify({ note: "Made-up demo data", ...s }, null, 2);
  return <DataView email={DEMO_USER.email} exportHref={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`} />;
}

export function ImportScreen() {
  return (
    <div className="max-w-4xl">
      <PageHeader title="Import" subtitle="Bring in your Google Sheet. In Sheets: File → Download → Comma-separated values (.csv), once per tab (Jobs, Job leads, Outreach)." />
      <p className="mb-4 rounded-md border border-border bg-accent/40 p-3 text-sm" data-testid="demo-import-note">
        In the demo, a CSV you pick is read by your browser only and never uploaded. Uploading an AI results file is off.
      </p>
      <ImportView />
      <ResultsUpload />
    </div>
  );
}

export function RunsScreen() {
  return <RunsView runs={useDemo().runs} live />;
}
