"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { compareSheet, type SheetComparison } from "./actions";
import { AppResults, LeadResults } from "./results";

/** Upload the Sheet's CSV exports and compare them with the app (nothing is saved). */
export function SheetCompare({ from, to }: { from: string; to: string }) {
  const hydrated = useHydrated();
  const [leadsFile, setLeadsFile] = useState<File | null>(null);
  const [jobsFile, setJobsFile] = useState<File | null>(null);
  const [res, setRes] = useState<SheetComparison | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="space-y-3" data-testid="sheet-compare" data-hydrated={hydrated || undefined}>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <label className="space-y-1">
          <span className="block font-medium">Job leads tab (CSV)</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => setLeadsFile(e.target.files?.[0] ?? null)} data-testid="sheet-leads-file" />
        </label>
        <label className="space-y-1">
          <span className="block font-medium">Jobs tab (CSV)</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => setJobsFile(e.target.files?.[0] ?? null)} data-testid="sheet-jobs-file" />
        </label>
      </div>
      <Button
        size="sm"
        disabled={pending || (!leadsFile && !jobsFile)}
        onClick={() =>
          start(async () => {
            setRes(null);
            const [leadsCsv, jobsCsv] = await Promise.all([leadsFile?.text(), jobsFile?.text()]);
            setRes(await compareSheet({ from, to, leadsCsv, jobsCsv }));
          })
        }
      >
        {pending ? "Comparing…" : "Compare"}
      </Button>
      {res?.error && <p className="text-sm text-destructive">{res.error}</p>}
      {res?.leads && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {res.leads.sheetRows} Sheet rows; {res.leads.leftOut} left out as posted before the range
            {res.leads.unreadable ? `; ${res.leads.unreadable} unreadable` : ""}.
          </p>
          <LeadResults cmp={res.leads} oldLabel="the Sheet" />
        </div>
      )}
      {res?.apps && <AppResults cmp={res.apps} />}
    </section>
  );
}
