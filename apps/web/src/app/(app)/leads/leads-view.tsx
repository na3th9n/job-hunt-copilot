"use client";
import { useActions, useAppHref } from "@/components/app-env";
import Link from "next/link";
import { useCallback, useMemo, useState, useTransition } from "react";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { PageHeader } from "@/components/page-header";
import { DataTable, Kbd } from "@/components/data-table";
import { FilterSelect, SearchBox, optionsFrom } from "@/components/filter-select";
import { Button } from "@/components/ui/button";
import { LEAD_SOURCE_LABEL, LEAD_STATUS_LABEL, StatusDot, type LeadStatus } from "@/lib/labels";
import { useHotkeys } from "@/lib/use-hotkeys";
import { OutreachButtons } from "./outreach-button";
import { PasteLink } from "./paste-link";
import { ScoreBreakdown, breakdownTitle, type StoredBreakdown } from "./score-breakdown";
import { useServerState } from "@/lib/use-server-state";

export type LeadRow = {
  id: string;
  company_name: string;
  role_title: string;
  location: string | null;
  track: string | null;
  source: string;
  status: LeadStatus;
  priority_band: number | null;
  score: string | number | null;
  score_breakdown: StoredBreakdown | null;
  why: string | null;
  verified_live_at: string | null;
  visa_note: string | null;
  experience_req: string | null;
  comp_range: string | null;
  posted_at: string | null;
  created_at: string;
  status_changed_at: string;
  apply_url: string | null;
  source_url: string | null;
  notes: { what?: string; size?: string; outreach?: string; caveats?: string; posted?: string };
  notes_raw: string | null;
};

const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : "";

/** Only web links are ever opened or linked (guards old rows too). */
const webLink = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

const scoreOf = (r: LeadRow) => (r.score == null ? null : Number(r.score));

const columns: ColumnDef<LeadRow, unknown>[] = [
  {
    id: "priority",
    header: "P",
    size: 36,
    // Band first, then the higher score within a band.
    accessorFn: (r) => (r.priority_band ?? 9) * 1000 - (scoreOf(r) ?? -1),
    cell: ({ row }) =>
      row.original.priority_band ? (
        <span className={row.original.priority_band === 1 ? "font-bold text-highlight" : "text-muted-foreground"}>
          {row.original.priority_band}
        </span>
      ) : (
        <span className="text-muted-foreground">–</span>
      ),
  },
  { accessorKey: "company_name", header: "Company", size: 170, cell: ({ getValue }) => <span className="font-medium">{getValue() as string}</span> },
  {
    id: "score",
    header: "Score",
    size: 64,
    accessorFn: (r) => scoreOf(r) ?? -1,
    sortDescFirst: true,
    cell: ({ row }) => {
      const s = scoreOf(row.original);
      return s == null ? (
        <span className="text-muted-foreground">–</span>
      ) : (
        <span className="tabular-nums" title={breakdownTitle(row.original.score_breakdown)} data-testid="lead-score">
          {Math.round(s)}
        </span>
      );
    },
  },
  {
    accessorKey: "role_title",
    header: "Role",
    cell: ({ row }) => (
      <div className="min-w-0">
        <div>{row.original.role_title}</div>
        {row.original.why && (
          <div className="truncate text-xs text-muted-foreground" title={row.original.why} data-testid="lead-why">
            {row.original.why}
          </div>
        )}
      </div>
    ),
  },
  { accessorKey: "location", header: "Location", size: 150, cell: ({ getValue }) => <span className="text-muted-foreground">{(getValue() as string) ?? ""}</span> },
  { accessorKey: "track", header: "Track", size: 100, cell: ({ getValue }) => <span className="text-muted-foreground">{(getValue() as string) ?? ""}</span> },
  {
    accessorKey: "status",
    header: "Status",
    size: 110,
    sortingFn: (a, b) => STATUS_ORDER.indexOf(a.original.status) - STATUS_ORDER.indexOf(b.original.status),
    cell: ({ row }) => (
      <span className="flex items-center gap-1.5" data-testid="lead-status">
        <StatusDot status={row.original.status} />
        {LEAD_STATUS_LABEL[row.original.status]}
      </span>
    ),
  },
  {
    id: "added",
    header: "Added",
    size: 72,
    accessorFn: (r) => r.posted_at ?? r.created_at,
    cell: ({ row }) => <span className="text-muted-foreground">{shortDate(row.original.posted_at ?? row.original.created_at)}</span>,
  },
];

const STATUS_ORDER: LeadStatus[] = ["not_applied", "pending", "applied", "skipped", "closed", "expired"];

/** Leads: dense table + side panel + Linear-style keys (D14). */
export function LeadsView({ initialLeads }: { initialLeads: LeadRow[] }) {
  const { setLeadStatus } = useActions();
  const href = useAppHref();
  const [rows, setLeads] = useServerState(initialLeads);
  // A refresh read before a save can arrive after it, so remember what was saved
  // and when, and ignore rows older than that.
  const [saved, setSaved] = useState<Record<string, { status: LeadStatus; at: string }>>({});
  const leads = useMemo(
    () =>
      rows.map((l) => {
        const s = saved[l.id];
        return s && Date.parse(s.at) > Date.parse(l.status_changed_at ?? "1970-01-01") ? { ...l, status: s.status, status_changed_at: s.at } : l;
      }),
    [rows, saved],
  );
  const [status, setStatus] = useState<string>("not_applied");
  const [priority, setPriority] = useState("");
  const [track, setTrack] = useState("");
  const [location, setLocation] = useState("");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "priority", desc: false }]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [message, setMessage] = useState<string>();
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter(
      (l) =>
        (!status || l.status === status) &&
        (!priority || String(l.priority_band ?? "") === priority) &&
        (!track || l.track === track) &&
        (!location || l.location === location) &&
        (!source || l.source === source) &&
        (!q || `${l.company_name} ${l.role_title} ${l.location ?? ""} ${l.why ?? ""} ${l.notes_raw ?? ""}`.toLowerCase().includes(q)),
    );
  }, [leads, status, priority, track, location, source, query]);

  const statusCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of leads) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [leads]);

  // Keep a valid selection: if the selected lead left the list, select the one now in its place.
  const selectedIndex = selectedId ? order.indexOf(selectedId) : -1;
  const effectiveId = selectedIndex >= 0 ? selectedId : (order[0] ?? null);
  const selected = leads.find((l) => l.id === effectiveId) ?? null;

  const onRowsChange = useCallback((ids: string[]) => setOrder(ids), []);

  const move = (delta: number) => {
    if (!order.length) return;
    const i = effectiveId ? order.indexOf(effectiveId) : -1;
    setSelectedId(order[Math.min(order.length - 1, Math.max(0, i + delta))]!);
  };

  const changeStatus = (lead: LeadRow, next: LeadStatus) => {
    if (lead.status === next) return;
    const previous = lead.status;
    // Select the next row first, so after a lead drops out of the filter you're on the following one.
    const i = order.indexOf(lead.id);
    const after = order[i + 1] ?? order[i - 1] ?? null;
    if (status && status !== next) setSelectedId(after);
    setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, status: next, status_changed_at: new Date().toISOString() } : l)));
    setMessage(`${lead.company_name}: ${LEAD_STATUS_LABEL[next]}`);
    startTransition(async () => {
      const res = await setLeadStatus(lead.id, next);
      if (res.error) {
        setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, status: previous } : l)));
        setMessage(res.error);
      } else {
        const at = res.changedAt;
        if (at) setSaved((all) => ({ ...all, [lead.id]: { status: next, at } }));
        if (res.applicationCreated) setMessage(`${lead.company_name}: Applied (added to Applications)`);
      }
    });
  };

  useHotkeys({
    j: () => move(1),
    ArrowDown: () => move(1),
    k: () => move(-1),
    ArrowUp: () => move(-1),
    s: () => selected && changeStatus(selected, "skipped"),
    h: () => selected && changeStatus(selected, "pending"),
    a: () => selected && changeStatus(selected, "applied"),
    n: () => selected && changeStatus(selected, "not_applied"),
    o: () => webLink(selected?.apply_url ?? null) && window.open(webLink(selected!.apply_url)!, "_blank", "noopener"),
    Enter: () => setPanelOpen(true),
    Escape: () => setPanelOpen(false),
    "/": () => document.getElementById("lead-search")?.focus(),
  });

  const statusOptions = [
    { value: "", label: `All (${leads.length})` },
    ...STATUS_ORDER.map((s) => ({ value: s, label: `${LEAD_STATUS_LABEL[s]} (${statusCounts[s] ?? 0})` })),
  ];

  return (
    <div>
      <PageHeader
        title="Leads"
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {filtered.length} shown · {leads.length} total
            </span>
            <span className="flex items-center gap-1">
              <Kbd>j</Kbd>
              <Kbd>k</Kbd> move
            </span>
            <span className="flex items-center gap-1">
              <Kbd>s</Kbd> skip <Kbd>h</Kbd> hold <Kbd>a</Kbd> applied <Kbd>n</Kbd> not applied
            </span>
            <span className="flex items-center gap-1">
              <Kbd>o</Kbd> open link
            </span>
          </span>
        }
      >
        <Link href={href("/leads/filtered")} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" data-testid="filtered-link">
          Filtered out →
        </Link>
      </PageHeader>

      <PasteLink />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchBox id="lead-search" value={query} onChange={setQuery} />
        <FilterSelect label="Status" value={status} onChange={setStatus} options={statusOptions} />
        <FilterSelect
          label="Priority"
          value={priority}
          onChange={setPriority}
          options={[{ value: "", label: "All" }, ...["1", "2", "3"].map((p) => ({ value: p, label: p }))]}
        />
        <FilterSelect label="Track" value={track} onChange={setTrack} options={optionsFrom(leads, (l) => l.track)} />
        <FilterSelect label="Location" value={location} onChange={setLocation} options={optionsFrom(leads, (l) => l.location)} />
        <FilterSelect
          label="Source"
          value={source}
          onChange={setSource}
          options={[{ value: "", label: "All" }, ...[...new Set(leads.map((l) => l.source))].map((s) => ({ value: s, label: LEAD_SOURCE_LABEL[s] ?? s }))]}
        />
        <span role="status" className="ml-auto text-xs text-muted-foreground" data-testid="toast">
          {message}
        </span>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <DataTable
            data={filtered}
            columns={columns}
            sorting={sorting}
            onSortingChange={setSorting}
            selectedId={effectiveId}
            onSelect={(id) => {
              setSelectedId(id);
              setPanelOpen(true);
            }}
            onRowsChange={onRowsChange}
            empty={leads.length ? "No leads match these filters." : "No leads yet. Import your Sheet on the Import page."}
          />
        </div>
        {panelOpen && selected && <LeadPanel lead={selected} onStatus={(s) => changeStatus(selected, s)} onClose={() => setPanelOpen(false)} />}
      </div>
    </div>
  );
}

function LeadPanel({ lead, onStatus, onClose }: { lead: LeadRow; onStatus: (s: LeadStatus) => void; onClose: () => void }) {
  const n = lead.notes ?? {};
  const parts = (["what", "size", "outreach", "caveats"] as const).filter((k) => n[k]);
  return (
    <aside className="w-full shrink-0 rounded-md border border-border bg-card p-4 lg:sticky lg:top-4 lg:w-[380px]" data-testid="side-panel" aria-label="Lead details">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{lead.company_name}</div>
          <h2 className="mt-1 text-base font-semibold leading-snug">{lead.role_title}</h2>
        </div>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close panel">
          ✕
        </button>
      </div>

      <dl className="mt-4 grid grid-cols-[90px_1fr] gap-y-1 text-sm">
        <dt className="text-muted-foreground">Status</dt>
        <dd className="flex items-center gap-1.5">
          <StatusDot status={lead.status} /> {LEAD_STATUS_LABEL[lead.status]}
        </dd>
        <dt className="text-muted-foreground">Priority</dt>
        <dd data-testid="panel-priority">
          {lead.priority_band ?? "–"}
          {lead.score != null && <span className="text-muted-foreground"> · score {Math.round(Number(lead.score))}</span>}
        </dd>
        <dt className="text-muted-foreground">Location</dt>
        <dd>{lead.location ?? "–"}</dd>
        <dt className="text-muted-foreground">Track</dt>
        <dd>{lead.track ?? "–"}</dd>
        <dt className="text-muted-foreground">Posted</dt>
        <dd>{lead.posted_at ? shortDate(lead.posted_at) : (n.posted ?? "–")}</dd>
        <dt className="text-muted-foreground">Source</dt>
        <dd>
          {webLink(lead.source_url) ? (
            <a href={webLink(lead.source_url)!} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
              {LEAD_SOURCE_LABEL[lead.source] ?? lead.source} ↗
            </a>
          ) : (
            (LEAD_SOURCE_LABEL[lead.source] ?? lead.source)
          )}
        </dd>
        <dt className="text-muted-foreground">Checked live</dt>
        <dd data-testid="panel-verified">{lead.verified_live_at ? shortDate(lead.verified_live_at) : "–"}</dd>
        {lead.experience_req && (
          <>
            <dt className="text-muted-foreground">Experience</dt>
            <dd>{lead.experience_req}</dd>
          </>
        )}
        {lead.comp_range && (
          <>
            <dt className="text-muted-foreground">Pay</dt>
            <dd>{lead.comp_range}</dd>
          </>
        )}
        {lead.visa_note && (
          <>
            <dt className="text-muted-foreground">Visa</dt>
            <dd>{lead.visa_note}</dd>
          </>
        )}
      </dl>

      {lead.why && (
        <p className="mt-3 text-sm leading-relaxed" data-testid="panel-why">
          <span className="text-xs font-medium text-muted-foreground">Why: </span>
          {lead.why}
        </p>
      )}
      {lead.score_breakdown && <ScoreBreakdown breakdown={lead.score_breakdown} />}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" onClick={() => onStatus("skipped")} disabled={lead.status === "skipped"}>
          Skip <Kbd>s</Kbd>
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStatus("pending")} disabled={lead.status === "pending"}>
          Hold <Kbd>h</Kbd>
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStatus("applied")} disabled={lead.status === "applied"}>
          Applied <Kbd>a</Kbd>
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStatus("not_applied")} disabled={lead.status === "not_applied"}>
          Reset <Kbd>n</Kbd>
        </Button>
      </div>

      {webLink(lead.apply_url) && (
        <a
          href={webLink(lead.apply_url)!}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 block truncate text-sm text-highlight underline-offset-4 hover:underline"
        >
          Open posting ↗ {lead.apply_url}
        </a>
      )}

      <OutreachButtons leadId={lead.id} company={lead.company_name} role={lead.role_title} />

      {parts.length > 0 && (
        <div className="mt-5 space-y-3 border-t border-border pt-4 text-sm leading-relaxed">
          {parts.map((k) => (
            <div key={k}>
              <div className="text-xs font-medium capitalize text-muted-foreground">{k}</div>
              <p className="mt-0.5 whitespace-pre-wrap">{n[k]}</p>
            </div>
          ))}
        </div>
      )}
      {lead.notes_raw && (
        <details className="mt-4 border-t border-border pt-3 text-sm" open={parts.length === 0}>
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Original notes</summary>
          <p className="mt-2 whitespace-pre-wrap leading-relaxed" data-testid="lead-notes">
            {lead.notes_raw}
          </p>
        </details>
      )}
    </aside>
  );
}
