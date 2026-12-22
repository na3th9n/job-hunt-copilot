import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { compareLeads, daysBefore } from "./compare";
import { importedLeads, newLeads } from "./queries";
import { LeadResults } from "./results";
import { SheetCompare } from "./sheet-compare";

export const metadata = { title: "Shadow mode · Job Hunt Copilot" };

type Search = Promise<{ from?: string; to?: string }>;

export default function ShadowPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ShadowContent searchParams={searchParams} />
    </Suspense>
  );
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

async function ShadowContent({ searchParams }: { searchParams: Search }) {
  await getCurrentUser();
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  let to = sp.to && YMD.test(sp.to) ? sp.to : today;
  let from = sp.from && YMD.test(sp.from) ? sp.from : daysBefore(to, 13);
  if (from > to) [from, to] = [to, from];

  const db = await createClient();
  const [old, fresh] = await Promise.all([importedLeads(db, from, to), newLeads(db, from, to)]);
  const cmp = compareLeads(old.leads, fresh, old.refound);

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Shadow mode"
        subtitle={
          <>
            Old scheduled task vs the app&apos;s Daily run prompt, side by side. <Link href="/runs" className="underline-offset-4 hover:underline">← Runs</Link>
          </>
        }
      />

      <section className="space-y-1 text-sm">
        <h2 className="font-semibold">How to run it (1–2 weeks)</h2>
        <ol className="list-decimal space-y-0.5 pl-5 text-muted-foreground">
          <li>Keep your old scheduled task running and writing to the Google Sheet.</li>
          <li>Schedule the app&apos;s Daily run prompt in your AI (Settings → Connect your AI) so both run every day.</li>
          <li>Once a week, export the Sheet&apos;s Job leads and Jobs tabs as CSV and compare them below (best), or re-import them on the Import page.</li>
          <li>Read this page. Switch over (turn the old task off) when the app finds what the old task finds, and the statuses agree.</li>
        </ol>
      </section>

      <form className="flex flex-wrap items-end gap-2 text-sm" data-testid="shadow-range">
        <label className="space-y-1">
          <span className="block text-xs text-muted-foreground">From</span>
          <input type="date" name="from" defaultValue={from} className="rounded-md border border-border bg-background px-2 py-1" />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-muted-foreground">To</span>
          <input type="date" name="to" defaultValue={to} className="rounded-md border border-border bg-background px-2 py-1" />
        </label>
        <button type="submit" className="h-8 rounded-md border border-border px-3 hover:bg-accent">
          Show
        </button>
      </form>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Compare with a Sheet export (recommended)</h2>
        <p className="text-sm text-muted-foreground">
          Choose the CSV files you exported. Nothing is saved. Leads are matched by company + role; Sheet leads posted well before the range are left out.
        </p>
        <SheetCompare from={from} to={to} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">From what&apos;s already in the app</h2>
        <p className="text-sm text-muted-foreground">
          Leads re-imported from the Sheet in this range (old task) vs leads your AI sent through the connector, import link or a file (new prompts):{" "}
          {old.leads.length} imported, {fresh.length} from the prompts.
        </p>
        <LeadResults cmp={cmp} oldLabel="the old task (imported)" />
        <p className="text-xs text-muted-foreground">
          Limits: the app keeps one row per job, so when both found the same job only the first copy is stored. If the old task found it first and
          the app&apos;s AI found it again, it counts as found by both. If the app found it first, the re-import skips it, and it shows as &quot;only the
          app&quot; here. Application statuses can&apos;t be compared this way either, since a re-import never overwrites a status already in the app.
          The CSV comparison above has neither limit.
        </p>
      </section>
    </div>
  );
}
