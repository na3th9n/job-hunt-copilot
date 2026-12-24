"use client";
import { useAppHref } from "@/components/app-env";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { FilterSelect, SearchBox } from "@/components/filter-select";
import { useHydrated } from "@/lib/use-hydrated";

export type FilteredRow = {
  id: string;
  run_id: string | null;
  source: string;
  company: string | null;
  role: string | null;
  url: string | null;
  reason: string;
  created_at: string;
};
export type FilteredRun = { id: string; type: string; started_at: string | null; created_at: string; channel: string | null };

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Groups free-text reasons into a few buckets for the filter, e.g. "Needs 3+ years" → Experience. */
export function reasonGroup(reason: string): string {
  const r = reason.toLowerCase();
  if (/defen[cs]e|military|weapon|clearance/.test(r)) return "Defense / clearance";
  if (/year|senior|staff|principal|lead\b|manager|experience/.test(r)) return "Experience / seniority";
  if (/intern|co-?op|part[- ]time/.test(r)) return "Internship";
  if (/location|outside|relocat|country|city|remote/.test(r)) return "Location";
  if (/already|duplicate|tracked|known/.test(r)) return "Already tracked";
  if (/live|closed|expired|no longer|404|couldn.t (open|confirm)/.test(r)) return "Closed / not live";
  if (/visa|citizen|sponsor|authori[sz]/.test(r)) return "Work authorization";
  if (/pay|salary|comp/.test(r)) return "Pay";
  if (/excluded|industry/.test(r)) return "Excluded company / industry";
  return "Other";
}

/** The filtered-out log: every posting the user's AI skipped, with its reason (spec §6.8). */
export function FilteredView({ rows, runs, limit }: { rows: FilteredRow[]; runs: FilteredRun[]; limit: number }) {
  const href = useAppHref();
  const hydrated = useHydrated();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [run, setRun] = useState("");
  const [source, setSource] = useState("");

  const runById = useMemo(() => new Map(runs.map((r) => [r.id, r])), [runs]);
  const runLabel = (id: string | null) => {
    if (!id) return "No run";
    const r = runById.get(id);
    // Times are shown in the viewer's time zone, so only once in the browser.
    if (!hydrated) return "Run";
    return r ? `${dateTime(r.started_at ?? r.created_at)}${r.channel ? ` · ${r.channel}` : ""}` : "Run";
  };

  const groups = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of rows) c.set(reasonGroup(r.reason), (c.get(reasonGroup(r.reason)) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!group || reasonGroup(r.reason) === group) &&
        (!run || (r.run_id ?? "none") === run) &&
        (!source || r.source === source) &&
        (!q || `${r.company ?? ""} ${r.role ?? ""} ${r.reason}`.toLowerCase().includes(q)),
    );
  }, [rows, group, run, source, query]);

  const runOptions = [
    { value: "", label: "All" },
    ...[...new Set(rows.map((r) => r.run_id ?? "none"))].map((id) => ({ value: id, label: runLabel(id === "none" ? null : id) })),
  ];

  return (
    <div data-testid="filtered-view" data-hydrated={hydrated ? "" : undefined}>
      <PageHeader
        title="Filtered out"
        subtitle={`Postings your AI looked at and skipped, with the reason. ${rows.length >= limit ? `Showing the latest ${limit}.` : `${rows.length} in total.`} If a filter looks too strict, change it in Settings → Searches.`}
      >
        <Link href={href("/leads")} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          ← Leads
        </Link>
      </PageHeader>

      {groups.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2 text-xs" data-testid="reason-groups">
          {groups.map(([g, n]) => (
            <button
              key={g}
              onClick={() => setGroup(group === g ? "" : g)}
              className={`rounded-full border px-2.5 py-1 ${group === g ? "border-highlight text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}
            >
              {g} · {n}
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchBox id="filtered-search" value={query} onChange={setQuery} />
        <FilterSelect label="Reason" value={group} onChange={setGroup} options={[{ value: "", label: "All" }, ...groups.map(([g]) => ({ value: g, label: g }))]} />
        <FilterSelect label="Run" value={run} onChange={setRun} options={runOptions} />
        <FilterSelect
          label="Source"
          value={source}
          onChange={setSource}
          options={[{ value: "", label: "All" }, ...[...new Set(rows.map((r) => r.source))].sort().map((s) => ({ value: s, label: s }))]}
        />
        <span className="ml-auto text-xs text-muted-foreground">{shown.length} shown</span>
      </div>

      <div className="overflow-hidden rounded-md border border-border">
        <table className="w-full border-collapse text-sm" data-testid="filtered-table">
          <thead className="bg-background text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="h-9 px-3 font-medium">Company</th>
              <th className="h-9 px-3 font-medium">Role</th>
              <th className="h-9 px-3 font-medium">Reason</th>
              <th className="h-9 px-3 font-medium">Source</th>
              <th className="h-9 px-3 font-medium">Run</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  {rows.length ? "Nothing matches these filters." : "Nothing filtered out yet. When your AI runs the Job search prompt, the postings it skips show up here."}
                </td>
              </tr>
            ) : (
              shown.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0" data-testid="filtered-row">
                  <td className="px-3 py-1.5 font-medium">{r.company ?? "–"}</td>
                  <td className="px-3 py-1.5">
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                        {r.role ?? "Posting"} ↗
                      </a>
                    ) : (
                      (r.role ?? "–")
                    )}
                  </td>
                  <td className="px-3 py-1.5" data-testid="filtered-reason">
                    {r.reason}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">{r.source}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">
                    {r.run_id ? (
                      <Link href={href("/runs")} className="underline-offset-4 hover:underline">
                        {runLabel(r.run_id)}
                      </Link>
                    ) : (
                      "–"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
