"use client";
import { useActions, useAppHref } from "@/components/app-env";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/lib/labels";
import { useHydrated } from "@/lib/use-hydrated";
import type { CompanySummary } from "./group";

const inputCls = "h-8 rounded-md border border-border bg-background px-2 text-sm outline-none focus:border-ring";

export function CompaniesView({ companies, statusLabels }: { companies: CompanySummary[]; statusLabels: Record<string, string> }) {
  const { unwatchCompany, watchCompany } = useActions();
  const href = useAppHref();
  const hydrated = useHydrated();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [watchedOnly, setWatchedOnly] = useState(false);
  const [newName, setNewName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return companies.filter((c) => (!watchedOnly || c.watched) && (!needle || c.name.toLowerCase().includes(needle)));
  }, [companies, q, watchedOnly]);
  const watchedCount = companies.filter((c) => c.watched).length;

  function toggle(c: CompanySummary) {
    if (c.watched && (c.tierOverride != null || c.locationExempt || c.hasNotes) && !confirm(`Stop watching ${c.name}? This also clears your tier, notes and location setting for it.`)) return;
    setMsg(null);
    start(async () => {
      const res = c.watched ? await unwatchCompany(c.key) : await watchCompany(c.name);
      if (res.error) setMsg(res.error);
      else router.refresh();
    });
  }

  function add() {
    setMsg(null);
    start(async () => {
      const res = await watchCompany(newName);
      if (res.error) setMsg(res.error);
      else {
        setNewName("");
        router.refresh();
      }
    });
  }

  return (
    <div data-testid="companies" data-hydrated={hydrated ? "" : undefined}>
      <PageHeader
        title="Companies"
        subtitle={`${companies.length} companies from your leads, applications and contacts · ${watchedCount} on your watch-list`}
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Search companies" placeholder="Search companies" className={`${inputCls} w-56`} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <input type="checkbox" checked={watchedOnly} onChange={(e) => setWatchedOnly(e.target.checked)} />
          Watch-list only
        </label>
        <form
          className="ml-auto flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input aria-label="Company to watch" placeholder="Add a company to watch" className={`${inputCls} w-56`} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={pending || !newName.trim()}>
            Watch
          </Button>
        </form>
      </div>
      {msg && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {msg}
        </p>
      )}

      {shown.length === 0 ? (
        <p className="rounded-md border border-border p-6 text-sm text-muted-foreground" data-testid="no-companies">
          {companies.length === 0
            ? "No companies yet. They appear here as your AI finds leads, you import applications, or you add a company to watch."
            : "No companies match."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-accent/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Tier</th>
                <th className="px-3 py-2 font-medium">Leads</th>
                <th className="px-3 py-2 font-medium">Applications</th>
                <th className="px-3 py-2 font-medium">Contacts</th>
                <th className="px-3 py-2 font-medium">Outreach</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const tier = c.tierOverride ?? c.tier;
                return (
                  <tr key={c.key} className="border-t border-border hover:bg-accent/30" data-testid="company-row">
                    <td className="px-3 py-1.5">
                      <Link href={href(`/companies/${encodeURIComponent(c.key)}`)} className="font-medium hover:underline">
                        {c.name}
                      </Link>
                      {c.locationExempt && <span className="ml-2 text-xs text-muted-foreground">location exempt</span>}
                      {c.hasNotes && <span className="ml-2 text-xs text-muted-foreground">notes</span>}
                    </td>
                    <td className="px-3 py-1.5 text-muted-foreground">{tier ?? "–"}</td>
                    <td className="px-3 py-1.5">
                      {c.leads}
                      {c.openLeads > 0 && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({c.openLeads} open{c.bestBand ? `, best P${c.bestBand}` : ""})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      {c.applications > 0 ? (
                        <span className="flex items-center gap-1.5">
                          {c.applications}
                          {c.latestAppStatus && (
                            <>
                              <StatusDot status={c.latestAppStatus} />
                              <span className="text-xs text-muted-foreground">{statusLabels[c.latestAppStatus] ?? c.latestAppStatus}</span>
                            </>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">{c.contacts}</td>
                    <td className="px-3 py-1.5">{c.outreach}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Button size="xs" variant={c.watched ? "secondary" : "outline"} disabled={pending} onClick={() => toggle(c)} data-testid="watch-toggle">
                        {c.watched ? "Watching" : "Watch"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
